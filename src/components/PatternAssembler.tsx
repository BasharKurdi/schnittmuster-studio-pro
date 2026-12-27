import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_BASE_MEASUREMENTS,
  PATTERN_SLOT_META,
  getSlotLabelAr,
  type BaseMeasurements,
  type PatternSlot,
  type SavedPatternPart,
} from '../types/patternPart';
import {
  computeFabricBadge,
  computeSeamAllowanceSvgPath,
  formatCutSpecSummaryAr,
  generateCadPart,
  getInternalLineStyle,
} from '../utils/cadPartGenerator';
import {
  EXTRA_SLOTS,
  PRIMARY_SLOTS,
  autoFitDependentParts,
  autoLayoutParts,
  buildAssemblySheetSvg,
  checkAssemblyConnections,
  getRotatedDims,
  scalePartToMeasurements,
  type PlacedAssemblyPart,
} from '../utils/patternAssembly';
import {
  buildAllCutPlans,
  buildCutPlanPrintPageSvg,
  buildPrintJob,
  buildPrintableHtmlDocument,
  type CutMaterialKind,
  type FabricLayMode,
  type PrintPaperFormat,
} from '../utils/cutPlanAndPrint';
import { CustomerManager } from './CustomerManager';
import { SewingGuidePanel } from './SewingGuidePanel';
import { PatternTextEditBar } from './PatternTextEditBar';
import { AiPatternComposerBox } from './AiPatternComposerBox';
import { type AiComposePlan } from '../utils/aiPatternComposer';
import { STARTER_CATALOG } from '../utils/starterCatalog';
import {
  applyPatternEditActions,
  type PatternEditAction,
  type PatternEditState,
} from '../utils/patternTextEdit';
import {
  PROJECT_STATUS_META,
  loadWorkspace,
  saveWorkspace,
  type ArchiveProject,
  type AssemblySnapshot,
  type ProjectStatus,
} from '../utils/workspaceStorage';
import { AppHeader, type AppArea } from './AppHeader';

const LOCAL_PARTS_KEY = 'alkurdi_pattern_parts_v1';

function readLocalPartsFallback(): SavedPatternPart[] {
  try {
    const raw = localStorage.getItem(LOCAL_PARTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('[PatternAssembler] Failed to read local parts fallback:', err);
    return [];
  }
}

export interface AssemblerInitialPayload {
  sourceLabel: string;
  snapshot: AssemblySnapshot;
  customerName?: string;
}

export interface PatternAssemblerProps {
  onBackToStudio: () => void;
  onNavigateArea?: (area: AppArea) => void;
  onOpenCatalog?: () => void;
  initialPayload?: AssemblerInitialPayload | null;
  onConsumeInitialPayload?: () => void;
}

export const PatternAssembler: React.FC<PatternAssemblerProps> = ({
  onBackToStudio,
  onNavigateArea,
  onOpenCatalog,
  initialPayload,
  onConsumeInitialPayload,
}) => {
  const [libraryParts, setLibraryParts] = useState<SavedPatternPart[]>([]);
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [sidebarFilter, setSidebarFilter] = useState<'all' | 'templates' | 'mine'>('all');
  const [sidebarSearch, setSidebarSearch] = useState<string>('');
  const [activeToolPanel, setActiveToolPanel] = useState<'none' | 'composer' | 'textedit'>('none');
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const [targetMeas, setTargetMeas] = useState<BaseMeasurements>({ ...DEFAULT_BASE_MEASUREMENTS });
  const [showTargetMeas, setShowTargetMeas] = useState<boolean>(false);

  const [placedParts, setPlacedParts] = useState<PlacedAssemblyPart[]>([]);
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [seamAllowanceCm, setSeamAllowanceCm] = useState<number>(1.5);
  const [zoom, setZoom] = useState<number>(1);
  const [autoFitUndoStack, setAutoFitUndoStack] = useState<PlacedAssemblyPart[] | null>(null);
  const [autoFitLogs, setAutoFitLogs] = useState<string[]>([]);

  // Sub-tab & Print Tiling state (Step 2/4, 3/4 & Extension 1/3)
  const [activeTab, setActiveTab] = useState<'assemble' | 'cutplan' | 'print' | 'guide'>('assemble');
  const [printFormat, setPrintFormat] = useState<PrintPaperFormat>('A4');
  const [printMarginMm, setPrintMarginMm] = useState<10 | 15>(10);
  const [skipEmptyPages, setSkipEmptyPages] = useState<boolean>(true);
  const [includeOverviewPage, setIncludeOverviewPage] = useState<boolean>(true);
  const [splitCorsetPanels, setSplitCorsetPanels] = useState<boolean>(false);
  const [includeCutPlanInPrint, setIncludeCutPlanInPrint] = useState<boolean>(false);
  const [previewPageKey, setPreviewPageKey] = useState<string>('overview');

  // Fabric & Cut-Plan state (Step 3/4)
  const [selectedMaterial, setSelectedMaterial] = useState<CutMaterialKind>('main');
  const [fabricWidthCm, setFabricWidthCm] = useState<number>(140);
  const [layMode, setLayMode] = useState<FabricLayMode>('folded');
  const [oneWayFabric, setOneWayFabric] = useState<boolean>(false);
  const [allowRotate90, setAllowRotate90] = useState<boolean>(false);
  const [bufferPercent, setBufferPercent] = useState<number>(10);
  const [cutGapCm, setCutGapCm] = useState<number>(0.5);
  const [cutZoom, setCutZoom] = useState<number>(1);

  // Customer Measurements Manager state (Step 4/4)
  const [customersModalOpen, setCustomersModalOpen] = useState<boolean>(false);
  const [activeCustomerName, setActiveCustomerName] = useState<string | null>(null);
  const [activeCustomerModified, setActiveCustomerModified] = useState<boolean>(false);

  // Text-Edit Undo Stack (up to 5 snapshots, Extension 2/3)
  const [textEditUndoStack, setTextEditUndoStack] = useState<PatternEditState[]>([]);

  // Archive Save & Initial Payload state (Extension 3/3)
  const [loadedBanner, setLoadedBanner] = useState<string | null>(null);
  const [saveArchiveOpen, setSaveArchiveOpen] = useState<boolean>(false);
  const [archiveTitle, setArchiveTitle] = useState<string>('');
  const [archiveStatus, setArchiveStatus] = useState<ProjectStatus>('draft');
  const [archiveNotes, setArchiveNotes] = useState<string>('');
  const [archiveSavedMsg, setArchiveSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!initialPayload) return;
    let cancelled = false;
    const loadFromPayload = async () => {
      const snap = initialPayload.snapshot;
      const target = { ...DEFAULT_BASE_MEASUREMENTS, ...(snap.targetMeasurements || {}) };
      setTargetMeas(target);
      setSeamAllowanceCm(snap.seamAllowanceCm ?? 1.5);
      setSplitCorsetPanels(Boolean(snap.splitCorsetPanels));
      if (snap.fabricWidthCm) setFabricWidthCm(snap.fabricWidthCm);
      if (snap.fabricLayout) setLayMode(snap.fabricLayout);
      if (initialPayload.customerName) {
        setActiveCustomerName(initialPayload.customerName);
        setActiveCustomerModified(false);
      }

      const loadedParts: SavedPatternPart[] = [];
      const missingIds: string[] = [];
      const customMap = new Map<string, SavedPatternPart>();
      for (const cp of snap.customParts || []) customMap.set(cp.id, cp);

      const idsToLoad = snap.partIds?.length ? snap.partIds : Array.from(customMap.keys());
      for (const id of idsToLoad) {
        if (customMap.has(id)) {
          loadedParts.push(customMap.get(id)!);
          continue;
        }
        if (id.startsWith('catalog_')) continue;
        try {
          const res = await fetch(`/api/pattern-parts/${encodeURIComponent(id)}`);
          const data = await res.json();
          if (res.ok && data?.ok && data?.part?.geometry) {
            loadedParts.push(data.part);
          } else {
            missingIds.push(id);
          }
        } catch (err) {
          console.warn('[PatternAssembler] Missing Drive part when opening archive:', id, err);
          missingIds.push(id);
        }
      }

      if (cancelled) return;
      const placed: PlacedAssemblyPart[] = loadedParts.map((part, i) => {
        const s = scalePartToMeasurements(part, target);
        return {
          instanceId: `${part.id}_${Date.now()}_${i}`,
          part,
          geometry: s.geometry,
          anchors: s.anchors,
          cutSpec: s.cutSpec,
          fabricBadge: s.fabricBadge,
          scaledProportionally: s.scaledProportionally,
          xCm: 5,
          yCm: 5,
          rotationDeg: 0,
          mirrored: false,
        };
      });
      setPlacedParts(autoLayoutParts(placed));
      setLoadedBanner(initialPayload.sourceLabel);
      if (missingIds.length > 0) {
        setErrorMsg(`تنبيه: تعذر العثور على ${missingIds.length} قطعة في Google Drive وتم فتح باقي الأجزاء المتوفرة.`);
      }
      onConsumeInitialPayload?.();
    };
    loadFromPayload();
    return () => {
      cancelled = true;
    };
  }, [initialPayload, onConsumeInitialPayload]);

  const handleSaveToArchive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!archiveTitle.trim()) return;
    const { projects, events } = loadWorkspace();
    const nowIso = new Date().toISOString();
    const { svg } = buildAssemblySheetSvg(placedParts, seamAllowanceCm);
    const snapshot: AssemblySnapshot = {
      partIds: placedParts.map((p) => p.part.id),
      partTitles: placedParts.map((p) => p.part.nameAr),
      targetMeasurements: { ...targetMeas },
      seamAllowanceCm: ([0, 1, 1.5, 2].includes(seamAllowanceCm) ? seamAllowanceCm : 1.5) as 0 | 1 | 1.5 | 2,
      splitCorsetPanels,
      fabricWidthCm,
      fabricLayout: layMode,
      customParts: placedParts.filter((p) => p.part.id.startsWith('catalog_')).map((p) => p.part),
    };
    const newProj: ArchiveProject = {
      id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: archiveTitle.trim(),
      status: archiveStatus,
      notes: archiveNotes.trim(),
      customerName: activeCustomerName || undefined,
      previewSvg: svg,
      assemblySnapshot: snapshot,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const res = saveWorkspace([newProj, ...projects], events);
    if (!res.ok) {
      setErrorMsg(res.error || 'تعذر حفظ المشروع في الأرشيف.');
      return;
    }
    setSaveArchiveOpen(false);
    setArchiveTitle('');
    setArchiveNotes('');
    setArchiveSavedMsg('✓ تم حفظ التصميم في «الأرشيف والمواعيد».');
    setTimeout(() => setArchiveSavedMsg(null), 4000);
  };

  // Session cache for full part JSON fetched via GET /api/pattern-parts/:id
  const fullPartCacheRef = useRef<Map<string, SavedPatternPart>>(new Map());
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{ instanceId: string; startClientX: number; startClientY: number; origX: number; origY: number } | null>(null);

  const fetchPartsList = useCallback(async () => {
    setLoadingList(true);
    setErrorMsg(null);
    const local = readLocalPartsFallback();
    try {
      const res = await fetch('/api/pattern-parts/list');
      const data = await res.json();
      if (res.status === 501 && data?.code === 'DRIVE_BRIDGE_UPDATE_REQUIRED') {
        setErrorMsg(data.error || 'يجب تحديث سكربت Google Apps Script (Code.gs) لدعم مكتبة الأجزاء (bausteine).');
        setLibraryParts(local);
      } else if (res.ok && data?.ok && Array.isArray(data.items)) {
        const merged: SavedPatternPart[] = [...data.items];
        for (const lp of local) {
          if (!merged.some((d) => d.id === lp.id)) merged.push(lp);
        }
        setLibraryParts(merged);
      } else {
        setErrorMsg(data?.error || 'تعذر تحميل مكتبة الأجزاء من Google Drive — تم عرض الأجزاء المحلية.');
        setLibraryParts(local);
      }
    } catch (err: any) {
      setErrorMsg(`تعذر الاتصال بالخادم: ${String(err?.message || 'خطأ في الشبكة')} — تم عرض الأجزاء المحلية.`);
      setLibraryParts(local);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    fetchPartsList();
  }, [fetchPartsList]);

  const loadFullPart = useCallback(async (summaryPart: SavedPatternPart): Promise<SavedPatternPart> => {
    const cached = fullPartCacheRef.current.get(summaryPart.id);
    if (cached) return cached;
    try {
      const res = await fetch(`/api/pattern-parts/${encodeURIComponent(summaryPart.id)}`);
      const data = await res.json();
      if (res.ok && data?.ok && data?.part?.geometry) {
        fullPartCacheRef.current.set(summaryPart.id, data.part);
        return data.part;
      }
    } catch (err) {
      console.warn('[PatternAssembler] get_part fallback to summary/local:', err);
    }
    fullPartCacheRef.current.set(summaryPart.id, summaryPart);
    return summaryPart;
  }, []);

  const handleTogglePart = async (summaryPart: SavedPatternPart) => {
    const isPrimary = PRIMARY_SLOTS.includes(summaryPart.slot);
    const existingSamePart = placedParts.find((p) => p.part.id === summaryPart.id);
    if (existingSamePart) {
      setPlacedParts((prev) => prev.filter((p) => p.instanceId !== existingSamePart.instanceId));
      if (selectedInstanceId === existingSamePart.instanceId) setSelectedInstanceId(null);
      return;
    }

    const fullPart = await loadFullPart(summaryPart);
    const scaled = scalePartToMeasurements(fullPart, targetMeas);
    const newPlaced: PlacedAssemblyPart = {
      instanceId: `${fullPart.id}_${Date.now()}`,
      part: fullPart,
      geometry: scaled.geometry,
      anchors: scaled.anchors,
      cutSpec: scaled.cutSpec,
      fabricBadge: scaled.fabricBadge,
      scaledProportionally: scaled.scaledProportionally,
      xCm: 5,
      yCm: 5,
      rotationDeg: 0,
      mirrored: false,
    };

    setPlacedParts((prev) => {
      const filtered = isPrimary ? prev.filter((p) => p.part.slot !== fullPart.slot) : prev;
      return autoLayoutParts([...filtered, newPlaced]);
    });
    setSelectedInstanceId(newPlaced.instanceId);
    setAutoFitUndoStack(null);
    setAutoFitLogs([]);
  };

  const applyTargetMeasurements = (nextMeas: BaseMeasurements) => {
    setTargetMeas(nextMeas);
    setPlacedParts((prev) => {
      const rescaled = prev.map((item) => {
        const s = scalePartToMeasurements(item.part, nextMeas);
        return {
          ...item,
          geometry: s.geometry,
          anchors: s.anchors,
          cutSpec: s.cutSpec,
          fabricBadge: s.fabricBadge,
          scaledProportionally: s.scaledProportionally,
        };
      });
      return autoLayoutParts(rescaled);
    });
    setAutoFitUndoStack(null);
    setAutoFitLogs([]);
  };

  const handleCopyMeasurementsFromFirstPrimary = () => {
    const firstPrimary = placedParts.find((p) => PRIMARY_SLOTS.includes(p.part.slot));
    if (!firstPrimary?.part.baseMeasurements) return;
    applyTargetMeasurements({ ...DEFAULT_BASE_MEASUREMENTS, ...firstPrimary.part.baseMeasurements });
  };

  const connectionRows = useMemo(() => checkAssemblyConnections(placedParts), [placedParts]);

  const handleAutoFit = () => {
    setAutoFitUndoStack(placedParts.map((p) => ({ ...p })));
    const { parts, logs } = autoFitDependentParts(placedParts);
    setPlacedParts(autoLayoutParts(parts));
    setAutoFitLogs(logs.length > 0 ? logs : ['القياسات متطابقة بالفعل ولا تحتاج إلى تعديل.']);
  };

  const handleUndoAutoFit = () => {
    if (!autoFitUndoStack) return;
    setPlacedParts(autoFitUndoStack);
    setAutoFitUndoStack(null);
    setAutoFitLogs([]);
  };

  const handleRotateSelected = () => {
    if (!selectedInstanceId) return;
    setPlacedParts((prev) =>
      prev.map((p) =>
        p.instanceId === selectedInstanceId
          ? { ...p, rotationDeg: (((p.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270) }
          : p,
      ),
    );
  };

  const handleMirrorSelected = () => {
    if (!selectedInstanceId) return;
    setPlacedParts((prev) =>
      prev.map((p) => (p.instanceId === selectedInstanceId ? { ...p, mirrored: !p.mirrored } : p)),
    );
  };

  const handleRemoveSelected = () => {
    if (!selectedInstanceId) return;
    setPlacedParts((prev) => prev.filter((p) => p.instanceId !== selectedInstanceId));
    setSelectedInstanceId(null);
  };

  // Sheet dimensions
  const { sheetWidthCm, sheetHeightCm } = useMemo(() => {
    let maxX = 80;
    let maxY = 60;
    for (const item of placedParts) {
      const { w, h } = getRotatedDims(item);
      maxX = Math.max(maxX, item.xCm + w + 10);
      maxY = Math.max(maxY, item.yCm + h + 16);
    }
    return { sheetWidthCm: Math.round(maxX), sheetHeightCm: Math.round(maxY) };
  }, [placedParts]);

  const handlePiecePointerDown = (item: PlacedAssemblyPart, e: React.PointerEvent<SVGGElement>) => {
    e.stopPropagation();
    setSelectedInstanceId(item.instanceId);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    dragRef.current = {
      instanceId: item.instanceId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: item.xCm,
      origY: item.yCm,
    };
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scale = Math.min(rect.width / sheetWidthCm, rect.height / sheetHeightCm);
    const dxCm = (e.clientX - dragRef.current.startClientX) / scale;
    const dyCm = (e.clientY - dragRef.current.startClientY) / scale;
    const id = dragRef.current.instanceId;
    const nx = Math.max(1, Math.round((dragRef.current.origX + dxCm) * 10) / 10);
    const ny = Math.max(1, Math.round((dragRef.current.origY + dyCm) * 10) / 10);
    setPlacedParts((prev) => prev.map((p) => (p.instanceId === id ? { ...p, xCm: nx, yCm: ny } : p)));
  };

  const handleSvgPointerUp = () => {
    dragRef.current = null;
  };

  const handleExportSvg = () => {
    const { svg } = buildAssemblySheetSvg(placedParts, seamAllowanceCm);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `assembled_pattern_${Date.now()}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const printJob = useMemo(() => {
    if (placedParts.length === 0) return null;
    return buildPrintJob(placedParts, {
      format: printFormat,
      marginMm: printMarginMm,
      seamAllowanceCm,
      skipEmptyPages,
      includeOverviewPage,
      splitCorsetPanels,
    });
  }, [placedParts, printFormat, printMarginMm, seamAllowanceCm, skipEmptyPages, includeOverviewPage, splitCorsetPanels]);

  const cutPlans = useMemo(() => {
    if (placedParts.length === 0) return null;
    return buildAllCutPlans(placedParts, {
      fabricWidthCm,
      layMode,
      seamAllowanceCm,
      splitCorsetPanels,
      oneWayFabric,
      allowRotate90,
      bufferPercent,
      cutGapCm,
    });
  }, [placedParts, fabricWidthCm, layMode, seamAllowanceCm, splitCorsetPanels, oneWayFabric, allowRotate90, bufferPercent, cutGapCm]);

  const handleDownloadCutPlanSvg = () => {
    const activePlan = cutPlans?.[selectedMaterial];
    if (!activePlan) return;
    const blob = new Blob([activePlan.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cut_plan_${selectedMaterial}_${fabricWidthCm}cm_${Date.now()}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePrintViaIframe = () => {
    if (!printJob) return;
    setErrorMsg(null);
    try {
      const extraCutSvg =
        includeCutPlanInPrint && cutPlans ? buildCutPlanPrintPageSvg(cutPlans, printJob.paper) : null;
      const html = buildPrintableHtmlDocument(printJob, extraCutSvg);
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const cleanup = () => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      };

      const win = iframe.contentWindow;
      const doc = iframe.contentDocument || win?.document;
      if (!win || !doc) {
        cleanup();
        setErrorMsg('تعذر فتح إطار الطباعة. يمكنك استخدام زر "تحميل ملف طباعة (HTML)" بدلاً من ذلك.');
        return;
      }

      doc.open();
      doc.write(html);
      doc.close();

      win.addEventListener('afterprint', () => {
        setTimeout(cleanup, 300);
      });

      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch (printErr: any) {
          setErrorMsg(`تعذر بدء الطباعة: ${String(printErr?.message || 'خطأ غير معروف')}`);
          cleanup();
        }
      }, 250);

      // Fallback cleanup in case afterprint does not fire
      setTimeout(cleanup, 60000);
    } catch (err: any) {
      setErrorMsg(`تعذر تجهيز ملف الطباعة: ${String(err?.message || 'خطأ غير معروف')}`);
    }
  };

  const handleDownloadPrintHtml = () => {
    if (!printJob) return;
    const extraCutSvg =
      includeCutPlanInPrint && cutPlans ? buildCutPlanPrintPageSvg(cutPlans, printJob.paper) : null;
    const html = buildPrintableHtmlDocument(printJob, extraCutSvg);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pattern_print_${printJob.format}_${Date.now()}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      targetMeasurements: targetMeas,
      seamAllowanceCm,
      parts: placedParts.map((p) => ({
        partId: p.part.id,
        nameAr: p.part.nameAr,
        slot: p.part.slot,
        xCm: p.xCm,
        yCm: p.yCm,
        rotationDeg: p.rotationDeg,
        mirrored: p.mirrored,
        scaledProportionally: p.scaledProportionally,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `assembly_plan_${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const visibleLibrary = useMemo(
    () => (verifiedOnly ? libraryParts.filter((p) => p.verified) : libraryParts),
    [libraryParts, verifiedOnly],
  );

  const groupedBySlot = useMemo(() => {
    const map = new Map<PatternSlot, SavedPatternPart[]>();
    for (const p of visibleLibrary) {
      const arr = map.get(p.slot) || [];
      arr.push(p);
      map.set(p.slot, arr);
    }
    return map;
  }, [visibleLibrary]);

  const handleLoadStarterTemplate = (tpl: (typeof STARTER_CATALOG)[number]) => {
    const rawParts = tpl.buildTemplateParts(targetMeas);
    const nowTs = Date.now();
    const placed: PlacedAssemblyPart[] = rawParts.map((part, idx) => {
      const scaled = scalePartToMeasurements(part, targetMeas);
      return {
        instanceId: `${part.id}_${nowTs}_${idx}`,
        part,
        geometry: scaled.geometry,
        anchors: scaled.anchors,
        cutSpec: scaled.cutSpec,
        fabricBadge: scaled.fabricBadge,
        scaledProportionally: scaled.scaledProportionally,
        xCm: 5,
        yCm: 5,
        rotationDeg: 0,
        mirrored: false,
      };
    });
    setSeamAllowanceCm(tpl.defaultSeamAllowanceCm);
    setSplitCorsetPanels(tpl.slots.includes('corset'));
    setPlacedParts(autoLayoutParts(placed));
    setSelectedInstanceId(placed[0]?.instanceId || null);
    setAutoFitUndoStack(null);
    setAutoFitLogs([]);
    setActiveTab('assemble');
    setLoadedBanner(`تم تحميل القالب الجاهز: ${tpl.titleAr}`);
  };

  const selectedPlaced = placedParts.find((p) => p.instanceId === selectedInstanceId) || null;
  const hasParts = placedParts.length > 0;

  return (
    <div className="flex-1 min-h-0 h-full flex flex-col bg-[var(--background)] text-[var(--foreground)] overflow-y-auto lg:overflow-hidden overflow-x-hidden" dir="rtl">
      <AppHeader
        activeArea="assembler"
        onNavigate={(area) => {
          if (onNavigateArea) onNavigateArea(area);
          else if (area === 'studio') onBackToStudio();
        }}
      />

      {/* Compact Sub-bar: 4 Working Steps + Save to Archive */}
      <div className="px-3 sm:px-4 py-1.5 border-b border-[var(--border)] bg-[var(--background)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="inline-flex flex-wrap items-center rounded-lg border border-[var(--border)] bg-[var(--card)] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('assemble')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              activeTab === 'assemble'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-2xs'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            1. التجميع والقياس ({placedParts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cutplan')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              activeTab === 'cutplan'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-2xs'
                : hasParts
                ? 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                : 'text-[var(--muted-foreground)]/65 hover:text-[var(--foreground)]'
            }`}
          >
            2. خطة القص والقماش
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('print')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              activeTab === 'print'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-2xs'
                : hasParts
                ? 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                : 'text-[var(--muted-foreground)]/65 hover:text-[var(--foreground)]'
            }`}
          >
            3. طباعة <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>A4</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('guide')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              activeTab === 'guide'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-2xs'
                : hasParts
                ? 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                : 'text-[var(--muted-foreground)]/65 hover:text-[var(--foreground)]'
            }`}
          >
            4. دليل الخياطة والمساعد
          </button>
        </div>

        <button
          type="button"
          disabled={!hasParts}
          onClick={() => {
            setArchiveTitle(activeCustomerName ? `تصميم ${activeCustomerName}` : 'تصميم جديد');
            setSaveArchiveOpen((v) => !v);
          }}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            hasParts
              ? 'border border-[var(--primary)]/40 bg-[var(--primary)]/10 text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)]'
              : 'border border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)]'
          }`}
        >
          حفظ في الأرشيف
        </button>
      </div>

      {loadedBanner && (
        <div className="mx-4 mt-2 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-900 dark:text-sky-200 flex items-center justify-between gap-2">
          <span>{loadedBanner}</span>
          <button type="button" onClick={() => setLoadedBanner(null)} className="font-bold px-1 cursor-pointer">×</button>
        </div>
      )}

      {archiveSavedMsg && (
        <div className="mx-4 mt-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-800 dark:text-emerald-200">
          {archiveSavedMsg}
        </div>
      )}

      {saveArchiveOpen && (
        <form
          onSubmit={handleSaveToArchive}
          className="mx-4 mt-2 rounded-xl border border-emerald-500/40 bg-[var(--card)] p-3 flex flex-wrap items-end gap-2 text-xs"
        >
          <label className="flex-1 min-w-[160px] flex flex-col gap-0.5">
            <span className="font-semibold">اسم المشروع *</span>
            <input
              type="text"
              required
              value={archiveTitle}
              onChange={(e) => setArchiveTitle(e.target.value)}
              className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="font-semibold">الحالة</span>
            <select
              value={archiveStatus}
              onChange={(e) => setArchiveStatus(e.target.value as ProjectStatus)}
              className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1"
            >
              {PROJECT_STATUS_META.map((s) => (
                <option key={s.key} value={s.key}>{s.labelAr}</option>
              ))}
            </select>
          </label>
          <label className="flex-1 min-w-[160px] flex flex-col gap-0.5">
            <span className="font-semibold">ملاحظة قصيرة</span>
            <input
              type="text"
              value={archiveNotes}
              onChange={(e) => setArchiveNotes(e.target.value)}
              placeholder="اختياري..."
              className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1"
            />
          </label>
          <button type="submit" className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer">
            حفظ
          </button>
          <button type="button" onClick={() => setSaveArchiveOpen(false)} className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] cursor-pointer">
            إلغاء
          </button>
        </form>
      )}

      {errorMsg && (
        <div className="mx-4 mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: Assembly & Measurements */}
      {activeTab === 'assemble' ? (
      <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 gap-2.5 p-2.5 sm:p-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:pb-3 overflow-x-hidden">
        {/* Right Sidebar: Compact Measurements + Search + Filter Tabs + Starter Templates & Saved Parts */}
        <aside className="lg:col-span-4 xl:col-span-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-2.5 flex flex-col gap-2.5 shrink-0 lg:h-full lg:min-h-0 lg:overflow-y-auto overflow-x-hidden">
          {/* Compact 1-line Measurements Header */}
          <div className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-2 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[var(--foreground)] truncate">
                  المقاس: {activeCustomerName ? `${activeCustomerName}${activeCustomerModified ? ' (معدّل)' : ''}` : 'M — قياس افتراضي'}
                </div>
                <button
                  type="button"
                  onClick={() => setShowTargetMeas((v) => !v)}
                  className="text-[10px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  {showTargetMeas ? 'إخفاء الأرقام ▲' : 'تعديل القياسات بالسنتيمتر ▼'}
                </button>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {activeCustomerName && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCustomerName(null);
                      setActiveCustomerModified(false);
                    }}
                    title="إلغاء ربط الزبونة"
                    className="w-6 h-6 rounded border border-[var(--border)] text-[11px] text-[var(--muted-foreground)] hover:text-rose-600 cursor-pointer"
                  >
                    ×
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCustomersModalOpen(true)}
                  className="px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] font-semibold cursor-pointer"
                >
                  تغيير
                </button>
              </div>
            </div>

            {showTargetMeas && (
              <>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-1 border-t border-[var(--border)]">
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
                      <span className="text-[10px] text-[var(--muted-foreground)]">{lbl}</span>
                      <input
                        type="number"
                        value={targetMeas[k]}
                        onChange={(e) => {
                          if (activeCustomerName) setActiveCustomerModified(true);
                          applyTargetMeasurements({ ...targetMeas, [k]: Number(e.target.value) });
                        }}
                        className="rounded border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 text-xs"
                      />
                    </label>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCustomerName(null);
                      setActiveCustomerModified(false);
                      handleCopyMeasurementsFromFirstPrimary();
                    }}
                    disabled={placedParts.length === 0}
                    className="flex-1 py-1 px-2 rounded border border-[var(--border)] bg-[var(--card)] text-[10px] hover:bg-[var(--secondary)] disabled:opacity-40 cursor-pointer"
                  >
                    من أول قطعة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCustomerName(null);
                      setActiveCustomerModified(false);
                      applyTargetMeasurements({ ...DEFAULT_BASE_MEASUREMENTS });
                    }}
                    className="py-1 px-2 rounded border border-[var(--border)] bg-[var(--card)] text-[10px] hover:bg-[var(--secondary)] cursor-pointer"
                  >
                    افتراضي
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Search + Filter Tabs (All / Starter Templates / My Saved Parts) */}
          <div className="space-y-1.5">
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="بحث في القوالب والأجزاء..."
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-xs"
            />
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setSidebarFilter('all')}
                className={`py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  sidebarFilter === 'all'
                    ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs border border-[var(--border)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                الكل
              </button>
              <button
                type="button"
                onClick={() => setSidebarFilter('templates')}
                className={`py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  sidebarFilter === 'templates'
                    ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs border border-[var(--border)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                قوالب ({STARTER_CATALOG.length})
              </button>
              <button
                type="button"
                onClick={() => setSidebarFilter('mine')}
                className={`py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  sidebarFilter === 'mine'
                    ? 'bg-[var(--card)] text-[var(--foreground)] shadow-2xs border border-[var(--border)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                أجزائي ({libraryParts.length})
              </button>
            </div>
          </div>

          {/* Optional verified filter & refresh only when viewing My Saved Parts */}
          {sidebarFilter === 'mine' && (
            <div className="flex items-center justify-between gap-2 px-0.5 text-[11px]">
              <label className="flex items-center gap-1.5 text-[var(--muted-foreground)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => setVerifiedOnly(e.target.checked)}
                  className="rounded"
                />
                <span>المُراجعة فقط</span>
              </label>
              <button
                type="button"
                onClick={fetchPartsList}
                disabled={loadingList}
                className="px-2 py-0.5 rounded border border-[var(--border)] hover:bg-[var(--secondary)] text-[10px] cursor-pointer"
              >
                {loadingList ? 'جاري التحديث...' : '↻ تحديث'}
              </button>
            </div>
          )}

          {/* Filtered Content: Starter Templates + Saved Parts */}
          <div className="space-y-3 flex-1 min-h-0">
            {(() => {
              const q = sidebarSearch.trim().toLowerCase();
              const showTemplates = sidebarFilter === 'all' || sidebarFilter === 'templates';
              const showMine = sidebarFilter === 'all' || sidebarFilter === 'mine';
              const filteredTemplates = showTemplates
                ? STARTER_CATALOG.filter(
                    (tpl) =>
                      !q ||
                      tpl.titleAr.toLowerCase().includes(q) ||
                      tpl.descriptionAr.toLowerCase().includes(q) ||
                      tpl.fabricTipAr.toLowerCase().includes(q),
                  )
                : [];
              const filteredMine = showMine
                ? visibleLibrary.filter(
                    (part) =>
                      !q ||
                      String(part.nameAr || '').toLowerCase().includes(q) ||
                      String(part.sourceTitle || '').toLowerCase().includes(q) ||
                      getSlotLabelAr(part.slot).toLowerCase().includes(q),
                  )
                : [];

              return (
                <>
                  {/* Starter Templates */}
                  {showTemplates && filteredTemplates.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold text-[var(--muted-foreground)]">
                        قوالب جاهزة ({filteredTemplates.length})
                      </div>
                      <div className="space-y-1.5">
                        {filteredTemplates.map((tpl) => (
                          <div
                            key={tpl.id}
                            className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-2 flex items-start justify-between gap-2 hover:border-slate-400/70 transition-colors"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="text-xs font-semibold text-[var(--foreground)] leading-snug">
                                {tpl.titleAr}
                              </div>
                              <div className="text-[10px] text-[var(--muted-foreground)] line-clamp-1">
                                {tpl.difficultyAr} · {tpl.slots.length} أجزاء · {tpl.estimatedHoursAr}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleLoadStarterTemplate(tpl)}
                              className="px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[11px] font-semibold shrink-0 cursor-pointer"
                            >
                              + إضافة
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Saved User Parts */}
                  {showMine && filteredMine.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-[var(--muted-foreground)]">
                          أجزائي المحفوظة ({filteredMine.length})
                        </span>
                        {sidebarFilter === 'all' && (
                          <button
                            type="button"
                            onClick={fetchPartsList}
                            disabled={loadingList}
                            className="text-[10px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                          >
                            {loadingList ? '...' : '↻ تحديث'}
                          </button>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {filteredMine.map((part) => {
                          const isPicked = placedParts.some((p) => p.part.id === part.id);
                          return (
                            <div
                              key={part.id}
                              className={`p-2 rounded-lg border transition-colors flex items-center gap-2 ${
                                isPicked
                                  ? 'border-emerald-500/60 bg-emerald-500/5'
                                  : 'border-[var(--border)] bg-[var(--background)] hover:border-slate-400/70'
                              }`}
                            >
                              <svg
                                viewBox={`0 0 ${Math.max(10, (part.geometry?.widthCm || 20) + 4)} ${Math.max(10, (part.geometry?.heightCm || 20) + 4)}`}
                                className="w-9 h-9 rounded border border-[var(--border)] bg-white shrink-0"
                              >
                                <g transform="translate(2,2)">
                                  <path
                                    d={part.geometry?.svgPath || ''}
                                    fill={`${part.color || '#0284c7'}22`}
                                    stroke={part.color || '#0284c7'}
                                    strokeWidth="0.6"
                                  />
                                </g>
                              </svg>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1">
                                  <span className="text-xs font-semibold truncate">{part.nameAr}</span>
                                </div>
                                <div className="text-[10px] text-[var(--muted-foreground)] truncate">
                                  {getSlotLabelAr(part.slot)}
                                  {part.geometry?.widthCm ? ` · ${part.geometry.widthCm}×${part.geometry.heightCm} سم` : ''}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleTogglePart(part)}
                                className={`px-2 py-1 rounded-md text-[11px] font-semibold shrink-0 cursor-pointer border ${
                                  isPicked
                                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                    : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)]'
                                }`}
                              >
                                {isPicked ? '✓ مضاف' : '+ إضافة'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Quiet link to create new parts below templates */}
                  {showMine && filteredMine.length === 0 && (
                    <div className="rounded-lg border border-dashed border-[var(--border)] p-3 text-center space-y-1 text-[11px] text-[var(--muted-foreground)]">
                      <div>
                        {loadingList
                          ? 'جاري تحميل الأجزاء المحفوظة...'
                          : 'لا توجد أجزاء محفوظة خاصة بك بعد.'}
                      </div>
                      <a
                        href="/trainer"
                        className="inline-block text-xs font-semibold text-[var(--primary)] hover:underline"
                      >
                        + إنشاء جزء جديد في ورشة الأجزاء
                      </a>
                    </div>
                  )}

                  {filteredTemplates.length === 0 && filteredMine.length === 0 && q && (
                    <div className="text-center py-6 text-xs text-[var(--muted-foreground)]">
                      لا توجد نتائج مطابقة للبحث «{sidebarSearch}».
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </aside>

        {/* Left / Main Workspace: Single Slim Toolbar + Optional Expanded AI/Text Panel + 2D Sheet + Legend */}
        <section className="lg:col-span-8 xl:col-span-9 flex flex-col gap-2 min-w-0 lg:h-full lg:min-h-0">
          {/* Single Unified Slim Control Bar */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Smart Tools Toggles */}
              <button
                type="button"
                onClick={() => setActiveToolPanel((cur) => (cur === 'composer' ? 'none' : 'composer'))}
                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  activeToolPanel === 'composer'
                    ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)]'
                }`}
              >
                ✨ تجميع ذكي
              </button>
              <button
                type="button"
                onClick={() => setActiveToolPanel((cur) => (cur === 'textedit' ? 'none' : 'textedit'))}
                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  activeToolPanel === 'textedit'
                    ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)]'
                }`}
              >
                ✎ تعديل سريع
              </button>

              <span className="h-4 w-px bg-[var(--border)] mx-0.5 hidden sm:inline-block" aria-hidden="true" />

              {/* Arrange Group */}
              <button
                type="button"
                onClick={() => setPlacedParts((p) => autoLayoutParts(p))}
                disabled={!hasParts}
                className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] disabled:opacity-40 cursor-pointer"
              >
                ترتيب تلقائي
              </button>
              <button
                type="button"
                onClick={handleRotateSelected}
                disabled={!selectedPlaced}
                className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] disabled:opacity-40 cursor-pointer"
              >
                ↻ 90°
              </button>
              <button
                type="button"
                onClick={handleMirrorSelected}
                disabled={!selectedPlaced}
                className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] disabled:opacity-40 cursor-pointer"
              >
                ⇄ عكس
              </button>
              <button
                type="button"
                onClick={handleRemoveSelected}
                disabled={!selectedPlaced}
                className={`px-2 py-1 rounded-lg border transition-colors cursor-pointer disabled:opacity-40 ${
                  selectedPlaced
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20'
                    : 'border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]'
                }`}
              >
                حذف
              </button>

              <span className="h-4 w-px bg-[var(--border)] mx-0.5 hidden sm:inline-block" aria-hidden="true" />

              {/* View Group */}
              <select
                value={seamAllowanceCm}
                onChange={(e) => setSeamAllowanceCm(Number(e.target.value))}
                className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[11px]"
              >
                <option value={0}>هامش 0 سم</option>
                <option value={1}>هامش 1 سم</option>
                <option value={1.5}>هامش 1.5 سم</option>
                <option value={2}>هامش 2 سم</option>
              </select>
              <div className="flex items-center gap-0.5 border border-[var(--border)] bg-[var(--background)] rounded-lg px-1 py-0.5">
                <button type="button" onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.15) * 100) / 100))} className="px-1.5 cursor-pointer">−</button>
                <span className="text-[10px] font-mono w-9 text-center">{Math.round(zoom * 100)}%</span>
                <button type="button" onClick={() => setZoom((z) => Math.min(2.2, Math.round((z + 0.15) * 100) / 100))} className="px-1.5 cursor-pointer">+</button>
                <button type="button" onClick={() => setZoom(1)} className="px-1 text-[10px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer">ملاءمة</button>
              </div>
            </div>

            {/* End Actions: Export/More Dropdown + Next Step */}
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <button
                  type="button"
                  disabled={!hasParts}
                  onClick={() => setExportMenuOpen((v) => !v)}
                  className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-xs font-medium disabled:opacity-40 cursor-pointer"
                >
                  تصدير / المزيد ▾
                </button>
                {exportMenuOpen && hasParts && (
                  <div className="absolute left-0 mt-1 w-44 rounded-lg border border-[var(--border)] bg-[var(--card)] shadow-lg p-1 z-30 space-y-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        handleExportSvg();
                      }}
                      className="w-full text-right px-2.5 py-1.5 rounded-md hover:bg-[var(--secondary)] cursor-pointer"
                    >
                      تحميل <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>SVG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        handleExportJson();
                      }}
                      className="w-full text-right px-2.5 py-1.5 rounded-md hover:bg-[var(--secondary)] cursor-pointer"
                    >
                      تصدير <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>JSON</span>
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('cutplan')}
                disabled={!hasParts}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                  hasParts
                    ? 'bg-[var(--primary)] hover:opacity-95 text-[var(--primary-foreground)]'
                    : 'border border-[var(--border)] bg-[var(--background)] text-[var(--muted-foreground)]'
                }`}
              >
                المتابعة إلى خطة القص ←
              </button>
            </div>
          </div>

          <AiPatternComposerBox
            open={activeToolPanel === 'composer'}
            onOpenChange={(isOpen) => setActiveToolPanel(isOpen ? 'composer' : 'none')}
            hideHeader
            availableDriveParts={libraryParts.map((p) => ({
              id: p.id,
              title: p.nameAr,
              slot: p.slot,
              fabricNameAr: p.fabricBadge?.fabricNameAr,
              verified: p.verified,
            }))}
            availableCatalogTemplates={STARTER_CATALOG.map((t) => ({
              id: t.id,
              titleAr: t.titleAr,
              slots: t.slots,
              fabricTipAr: t.fabricTipAr,
            }))}
            currentParts={placedParts.map((pp) => ({
              id: pp.part.id,
              slot: pp.part.slot,
              title: pp.part.nameAr,
            }))}
            canUndo={textEditUndoStack.length > 0}
            onUndo={() => {
              if (!textEditUndoStack.length) return;
              const prev = textEditUndoStack[textEditUndoStack.length - 1];
              setTextEditUndoStack((s) => s.slice(0, -1));
              setPlacedParts(prev.placedParts);
              setSeamAllowanceCm(prev.seamAllowanceCm);
              setSplitCorsetPanels(prev.splitCorsetPanels);
              setFabricWidthCm(prev.fabricWidthCm);
              setLayMode(prev.layMode);
              setTargetMeas(prev.targetMeas);
            }}
            onApplyPlan={async (plan: AiComposePlan) => {
              // Save undo snapshot so user can undo smart compose with 1 click
              const snapshot: PatternEditState = {
                placedParts,
                seamAllowanceCm,
                splitCorsetPanels,
                fabricWidthCm,
                layMode,
                targetMeas,
              };
              setTextEditUndoStack((prev) => [...prev.slice(-4), snapshot]);

              const resolvedParts: SavedPatternPart[] = [];
              for (const item of plan.partsToUse) {
                let part: SavedPatternPart | null = null;
                if (item.source === 'drive') {
                  const local = libraryParts.find((lp) => lp.id === item.id);
                  if (local?.geometry?.points?.length) {
                    part = local;
                  } else {
                    try {
                      const r = await fetch(`/api/pattern-parts/${encodeURIComponent(item.id)}`);
                      const d = await r.json();
                      if (r.ok && d?.ok && d?.part?.geometry) part = d.part;
                    } catch (err) {
                      console.warn('[AiComposer] Failed to load Drive part:', item.id, err);
                    }
                  }
                } else if (item.source === 'catalog') {
                  const tpl = STARTER_CATALOG.find(
                    (t) => item.id === `catalog_${t.id}_${item.slot}` || item.id === t.id,
                  );
                  if (tpl) {
                    const tplParts = tpl.buildTemplateParts(targetMeas);
                    part = tplParts.find((tp) => tp.slot === item.slot) || null;
                  }
                }
                if (!part) {
                  const gen = generateCadPart(
                    item.slot,
                    {
                      fabricSpecific: plan.options.isSheerOrLace ? 'lace' : 'satin',
                      stretchPercent: plan.options.stretchPercent ?? 0,
                      corsetPanels: plan.options.corsetPanels ? plan.options.corsetPanels * 2 : undefined,
                    },
                    targetMeas,
                    {
                      includeDarts: plan.options.includeDarts,
                      includeBoning: plan.options.includeBoning,
                      corsetPanels: plan.options.corsetPanels,
                      includeLining: plan.options.includeLining,
                    },
                  );
                  const color = PATTERN_SLOT_META.find((m) => m.slot === item.slot)?.defaultColor || '#0284c7';
                  const nowIso = new Date().toISOString();
                  part = {
                    id: `generated_${item.slot}_${Date.now()}`,
                    nameAr: item.titleAr || getSlotLabelAr(item.slot),
                    slot: item.slot,
                    sourceLabelAr: getSlotLabelAr(item.slot),
                    color,
                    verified: false,
                    baseMeasurements: gen.baseMeasurements,
                    anchors: gen.anchors,
                    params: gen.params,
                    geometry: gen.geometry,
                    notesAr: item.reasonAr,
                    cutSpec: gen.cutSpec,
                    fabricBadge: computeFabricBadge(gen.params.fabricSpecific, gen.params.stretchPercent),
                    createdAt: nowIso,
                    updatedAt: nowIso,
                  };
                }
                if (part) {
                  // Apply suggested fabric/lining/boning options softly
                  const updatedPart: SavedPatternPart = {
                    ...part,
                    params: {
                      ...part.params,
                      ...(plan.options.includeDarts !== undefined ? { includeDarts: plan.options.includeDarts } : {}),
                      ...(plan.options.includeBoning !== undefined ? { includeBoning: plan.options.includeBoning } : {}),
                      ...(plan.options.includeLining !== undefined ? { includeLining: plan.options.includeLining } : {}),
                      ...(plan.options.corsetPanels !== undefined ? { corsetPanels: plan.options.corsetPanels } : {}),
                    },
                    fabricBadge: plan.options.fabricNameAr
                      ? {
                          ...(part.fabricBadge || computeFabricBadge(part.params.fabricSpecific, plan.options.stretchPercent ?? 0)),
                          fabricNameAr: plan.options.fabricNameAr,
                          ...(plan.options.isSheerOrLace !== undefined ? { isSheerOrLace: plan.options.isSheerOrLace } : {}),
                          ...(plan.options.stretchPercent !== undefined ? { stretchPercent: plan.options.stretchPercent } : {}),
                        }
                      : part.fabricBadge,
                  };
                  resolvedParts.push(updatedPart);
                }
              }

              if (plan.options.seamAllowanceCm !== undefined) setSeamAllowanceCm(plan.options.seamAllowanceCm);
              if (plan.options.splitCorsetPanels !== undefined) setSplitCorsetPanels(plan.options.splitCorsetPanels);

              const nowTs = Date.now();
              const scaledNew: PlacedAssemblyPart[] = resolvedParts.map((p, idx) => {
                const scaled = scalePartToMeasurements(p, targetMeas);
                return {
                  instanceId: `${p.id}_${nowTs}_${idx}`,
                  part: p,
                  geometry: scaled.geometry,
                  anchors: scaled.anchors,
                  cutSpec: scaled.cutSpec,
                  fabricBadge: scaled.fabricBadge,
                  scaledProportionally: scaled.scaledProportionally,
                  xCm: 5,
                  yCm: 5,
                  rotationDeg: 0,
                  mirrored: false,
                };
              });
              if (plan.mode === 'add_or_replace_parts' && placedParts.length > 0) {
                const slotsToReplace = new Set(
                  plan.partsToUse.filter((p) => p.replaceExistingSlot).map((p) => p.slot),
                );
                const kept = placedParts.filter((pp) => !slotsToReplace.has(pp.part.slot));
                const merged = autoLayoutParts([...kept, ...scaledNew]);
                setPlacedParts(merged);
              } else {
                setPlacedParts(autoLayoutParts(scaledNew));
              }
              setLoadedBanner(`🤖 ${plan.summaryAr}`);
              setActiveToolPanel('none');
            }}
          />

          <PatternTextEditBar
            open={activeToolPanel === 'textedit'}
            onOpenChange={(isOpen) => setActiveToolPanel(isOpen ? 'textedit' : 'none')}
            hideHeader
            state={{
              placedParts,
              seamAllowanceCm,
              splitCorsetPanels,
              fabricWidthCm,
              layMode,
              targetMeas,
            }}
            undoCount={textEditUndoStack.length}
            onApplyActions={(actions: PatternEditAction[]) => {
              const snapshot: PatternEditState = {
                placedParts,
                seamAllowanceCm,
                splitCorsetPanels,
                fabricWidthCm,
                layMode,
                targetMeas,
              };
              setTextEditUndoStack((prev) => [...prev.slice(-4), snapshot]);
              const { nextState, measurementsChanged } = applyPatternEditActions(actions, snapshot);
              setPlacedParts(nextState.placedParts);
              setSeamAllowanceCm(nextState.seamAllowanceCm);
              setSplitCorsetPanels(nextState.splitCorsetPanels);
              setFabricWidthCm(nextState.fabricWidthCm);
              setLayMode(nextState.layMode);
              setTargetMeas(nextState.targetMeas);
              if (measurementsChanged && activeCustomerName) {
                setActiveCustomerModified(true);
              }
            }}
            onUndoLastEdit={() => {
              if (textEditUndoStack.length === 0) return;
              const prev = textEditUndoStack[textEditUndoStack.length - 1];
              setTextEditUndoStack((s) => s.slice(0, -1));
              setPlacedParts(prev.placedParts);
              setSeamAllowanceCm(prev.seamAllowanceCm);
              setSplitCorsetPanels(prev.splitCorsetPanels);
              setFabricWidthCm(prev.fabricWidthCm);
              setLayMode(prev.layMode);
              setTargetMeas(prev.targetMeas);
            }}
          />

          {/* Connection Check Bar */}
          {connectionRows.length > 0 && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold">فحص تطابق نقاط التوصيل</div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleAutoFit}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    مواءمة تلقائية للقياسات
                  </button>
                  {autoFitUndoStack && (
                    <button
                      type="button"
                      onClick={handleUndoAutoFit}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[11px] cursor-pointer"
                    >
                      تراجع عن المواءمة
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                {connectionRows.map((row) => (
                  <div
                    key={row.id}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] border flex items-start gap-2 ${
                      row.status === 'green'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                        : row.status === 'amber'
                          ? 'bg-amber-500/10 border-amber-500/35 text-amber-900 dark:text-amber-200'
                          : 'bg-rose-500/10 border-rose-500/35 text-rose-900 dark:text-rose-200'
                    }`}
                  >
                    <span className="shrink-0">{row.status === 'green' ? '🟢' : row.status === 'amber' ? '🟡' : '🔴'}</span>
                    <div>
                      <div className="font-semibold">{row.labelAr}</div>
                      <div className="text-[10px] opacity-90">{row.detailAr}</div>
                    </div>
                  </div>
                ))}
              </div>
              {autoFitLogs.length > 0 && (
                <div className="text-[11px] text-indigo-800 dark:text-indigo-200 bg-indigo-500/10 rounded-lg px-2.5 py-1.5 space-y-0.5">
                  {autoFitLogs.map((l, i) => (
                    <div key={i}>• {l}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2D Interactive SVG Sheet */}
          <div className="flex-1 min-h-[280px] lg:min-h-0 rounded-xl border border-[var(--border)] bg-white overflow-auto p-2">
            {placedParts.length === 0 ? (
              <div className="h-full min-h-[260px] flex items-center justify-center p-4">
                <div className="max-w-md w-full rounded-xl border border-[var(--border)] bg-slate-50/70 p-5 text-center space-y-3.5">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900">ابدأ تجميع الباترون في 3 خطوات</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      1. اختر المقاس ← 2. أضف الأجزاء أو جرّب قالباً ← 3. احسب القماش واطبع
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSidebarFilter('templates');
                        if (onOpenCatalog && window.innerWidth < 1024) onOpenCatalog();
                      }}
                      className="px-4 py-2 rounded-lg bg-[var(--primary)] hover:opacity-95 text-[var(--primary-foreground)] text-xs font-bold cursor-pointer"
                    >
                      تصفح القوالب الجاهزة ({STARTER_CATALOG.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveToolPanel('composer')}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      ابدأ بالتجميع الذكي
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ width: `${Math.round(zoom * 100)}%`, minWidth: '100%' }}>
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${sheetWidthCm} ${sheetHeightCm}`}
                  onPointerMove={handleSvgPointerMove}
                  onPointerUp={handleSvgPointerUp}
                  onPointerCancel={handleSvgPointerUp}
                  className="w-full h-auto touch-none select-none"
                >
                  <defs>
                    <pattern id="assemblerCmGrid" width="5" height="5" patternUnits="userSpaceOnUse">
                      <path d="M 5 0 L 0 0 0 5" fill="none" stroke="#e2e8f0" strokeWidth="0.18" />
                    </pattern>
                  </defs>
                  <rect x="0" y="0" width={sheetWidthCm} height={sheetHeightCm} fill="url(#assemblerCmGrid)" />

                  {placedParts.map((item) => {
                    const { w, h } = getRotatedDims(item);
                    const isSel = item.instanceId === selectedInstanceId;
                    const saPath = computeSeamAllowanceSvgPath(item.geometry.points, seamAllowanceCm);
                    const cx = item.geometry.widthCm / 2;
                    const cy = item.geometry.heightCm / 2;
                    const tx = item.xCm + w / 2;
                    const ty = item.yCm + h / 2;
                    const sx = item.mirrored ? -1 : 1;
                    return (
                      <g
                        key={item.instanceId}
                        onPointerDown={(e) => handlePiecePointerDown(item, e)}
                        className="cursor-grab active:cursor-grabbing"
                      >
                        <g transform={`translate(${tx}, ${ty}) rotate(${item.rotationDeg}) scale(${sx}, 1) translate(${-cx}, ${-cy})`}>
                          {saPath && (
                            <path
                              d={saPath}
                              fill="none"
                              stroke="#94a3b8"
                              strokeWidth="0.22"
                              strokeDasharray="0.7 0.45"
                            />
                          )}
                          <path
                            d={item.geometry.svgPath}
                            fill={`${item.part.color || '#0284c7'}${isSel ? '2e' : '18'}`}
                            stroke={item.part.color || '#0284c7'}
                            strokeWidth={isSel ? '0.45' : '0.3'}
                          />
                          {(item.geometry.internalLines || []).map((line) => {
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
                                  <text x={mid.x + 1.1} y={mid.y} fontSize="1.25" fill={st.stroke}>
                                    {line.labelAr}
                                  </text>
                                )}
                              </g>
                            );
                          })}
                          {item.geometry.grainline && (
                            <line
                              x1={item.geometry.grainline.x1}
                              y1={item.geometry.grainline.y1}
                              x2={item.geometry.grainline.x2}
                              y2={item.geometry.grainline.y2}
                              stroke="#334155"
                              strokeWidth="0.18"
                              strokeDasharray="0.6 0.35"
                            />
                          )}
                          {(item.geometry.notches || []).map((nt, idx) => (
                            <circle key={idx} cx={nt.x} cy={nt.y} r="0.4" fill="#dc2626" />
                          ))}
                        </g>
                        {(() => {
                          const labelBaseY = Math.round((item.yCm + h + seamAllowanceCm + 2.6) * 10) / 10;
                          const cutSummary = formatCutSpecSummaryAr(item.cutSpec);
                          const fabLabel = `${item.fabricBadge.fabricNameAr} — ${item.fabricBadge.stretchPercent}%${item.fabricBadge.isSheerOrLace ? ' (شفاف/دانتيل)' : ''}`;
                          return (
                            <>
                              <text x={tx} y={labelBaseY} textAnchor="middle" fontSize="1.55" fill="#0f172a">
                                {item.part.nameAr} ({item.geometry.widthCm}×{item.geometry.heightCm} cm)
                              </text>
                              <text x={tx} y={labelBaseY + 1.9} textAnchor="middle" fontSize="1.2" fill="#475569">
                                {fabLabel}{cutSummary ? ` · ${cutSummary}` : ''}
                              </text>
                              {item.scaledProportionally && (
                                <text x={tx} y={labelBaseY + 3.7} textAnchor="middle" fontSize="1.2" fill="#b45309">
                                  معدّل يدويًا — تم القياس نسبيًا
                                </text>
                              )}
                            </>
                          );
                        })()}
                      </g>
                    );
                  })}

                  {/* 10x10 cm Calibration Square */}
                  <g transform={`translate(2, ${sheetHeightCm - 12})`}>
                    <rect x="0" y="0" width="10" height="10" fill="#ffffffcc" stroke="#0f172a" strokeWidth="0.25" />
                    <text x="5" y="5.5" textAnchor="middle" fontSize="1.5" fill="#0f172a">10×10 cm</text>
                  </g>
                </svg>
              </div>
            )}
          </div>

          {/* Compact Legend */}
          <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[var(--muted-foreground)] shrink-0">
            <span className="font-semibold text-[var(--foreground)]">دليل الخطوط:</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-0.5 bg-slate-400 inline-block" />هامش خياطة</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-0.5 bg-red-600 inline-block" />بنس / برنسيس</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-0.5 bg-blue-600 inline-block" />عظام كورسيه</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-0.5 bg-purple-600 inline-block" />قوس الصدر</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-0.5 bg-green-600 inline-block" />حد البطانة</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-0.5 bg-slate-900 inline-block" />خط الطي</span>
          </div>
        </section>
      </div>
      ) : activeTab === 'cutplan' ? (
        /* TAB 2: Fabric Consumption & Automatic Cutting Layout (Step 3/4) */
        <div className="flex-1 flex flex-col gap-3 p-3 min-h-0 overflow-y-auto overflow-x-hidden">
          {!cutPlans ? (
            <div className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] flex items-center justify-center p-6">
              <div className="max-w-md w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-5 text-center space-y-3">
                <div className="w-10 h-10 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-lg">
                  ✂️
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[var(--foreground)]">خطة القص واستهلاك القماش</h3>
                  <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                    بعد إضافة أجزاء الباترون، يتم هنا حساب الأمتار المطلوبة وترتيب القطع على القماش تلقائياً.
                  </p>
                </div>
                <ul className="text-[11px] text-[var(--muted-foreground)] text-right space-y-1 bg-[var(--card)] rounded-lg border border-[var(--border)] p-3">
                  <li>• حساب دقيق للقماش الأساسي والبطانة والفازلين</li>
                  <li>• اختيار عرض القماش (110 / 140 / 150 سم) ووضع الطي</li>
                  <li>• تنبيه تلقائي عند وجود قطعة أعرض من القماش</li>
                </ul>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('assemble')}
                    className="px-4 py-2 rounded-lg bg-[var(--primary)] hover:opacity-95 text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
                  >
                    → العودة إلى التجميع والقياس
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSidebarFilter('templates');
                      setActiveTab('assemble');
                    }}
                    className="px-3.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-semibold cursor-pointer"
                  >
                    جرّب قالباً جاهزاً
                  </button>
                </div>
              </div>
            </div>
          ) : (() => {
            const activePlan = cutPlans[selectedMaterial];
            return (
              <>
                {/* 3 Material Summary Cards (clickable filter) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(['main', 'lining', 'interfacing'] as CutMaterialKind[]).map((mat) => {
                    const pl = cutPlans[mat];
                    const isSel = selectedMaterial === mat;
                    return (
                      <button
                        key={mat}
                        type="button"
                        onClick={() => setSelectedMaterial(mat)}
                        className={`text-right p-3 rounded-xl border transition-all cursor-pointer ${
                          isSel
                            ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-400'
                            : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold">{pl.materialLabelAr}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--background)] border border-[var(--border)]">
                            {pl.totalPiecesCount > 0 ? `${pl.totalPiecesCount} قطعة` : 'غير مطلوب'}
                          </span>
                        </div>
                        {pl.totalPiecesCount > 0 ? (
                          <div className="mt-1.5 space-y-0.5 text-[11px]">
                            <div>
                              الموصى به (تقدير):{' '}
                              <strong className="text-emerald-700 dark:text-emerald-300 font-mono">
                                {pl.recommendedLengthM.toFixed(2)} م
                              </strong>
                            </div>
                            <div className="text-[10px] text-[var(--muted-foreground)]">
                              الصافي: {pl.netLengthM.toFixed(2)} م · الهدر: {pl.wastePercent}% · الاستغلال: {pl.utilizationPercent}%
                            </div>
                          </div>
                        ) : (
                          <div className="mt-1.5 text-[10px] text-[var(--muted-foreground)]">
                            لا توجد قطع مخصصة لهذه الطبقة
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Settings Bar */}
                <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="inline-flex items-center gap-1">
                      <span className="font-semibold">عرض القماش:</span>
                      {[110, 140, 150].map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setFabricWidthCm(w)}
                          className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                            fabricWidthCm === w
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)]'
                          }`}
                        >
                          {w} سم
                        </button>
                      ))}
                      <input
                        type="number"
                        min={40}
                        max={300}
                        value={fabricWidthCm}
                        onChange={(e) => setFabricWidthCm(Math.max(40, Number(e.target.value) || 140))}
                        className="w-16 rounded border border-[var(--border)] bg-[var(--background)] px-1.5 py-1 text-xs"
                      />
                    </div>

                    <div className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--background)] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setLayMode('folded')}
                        className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                          layMode === 'folded' ? 'bg-[var(--primary)] text-[var(--primary-foreground)]' : ''
                        }`}
                      >
                        طبقة مزدوجة (مطوي)
                      </button>
                      <button
                        type="button"
                        onClick={() => setLayMode('open')}
                        className={`px-2 py-1 rounded font-semibold cursor-pointer ${
                          layMode === 'open' ? 'bg-[var(--primary)] text-[var(--primary-foreground)]' : ''
                        }`}
                      >
                        طبقة واحدة (مفتوح)
                      </button>
                    </div>

                    <select
                      value={seamAllowanceCm}
                      onChange={(e) => setSeamAllowanceCm(Number(e.target.value))}
                      className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs"
                    >
                      <option value={0}>هامش 0 سم</option>
                      <option value={1}>هامش 1 سم</option>
                      <option value={1.5}>هامش 1.5 سم</option>
                      <option value={2}>هامش 2 سم</option>
                    </select>

                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={splitCorsetPanels}
                        onChange={(e) => setSplitCorsetPanels(e.target.checked)}
                      />
                      <span>فصل لوحات الكورسيه للقص</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={oneWayFabric}
                        onChange={(e) => {
                          setOneWayFabric(e.target.checked);
                          if (e.target.checked) setAllowRotate90(false);
                        }}
                      />
                      <span>قماش ذو اتجاه واحد / وبر / نقش</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowRotate90}
                        disabled={oneWayFabric}
                        onChange={(e) => setAllowRotate90(e.target.checked)}
                      />
                      <span>السماح بتدوير 90°</span>
                    </label>
                    <label className="inline-flex items-center gap-1">
                      <span>هامش أمان %:</span>
                      <input
                        type="number"
                        min={0}
                        max={40}
                        value={bufferPercent}
                        onChange={(e) => setBufferPercent(Math.max(0, Math.min(40, Number(e.target.value) || 0)))}
                        className="w-12 rounded border border-[var(--border)] bg-[var(--background)] px-1 py-0.5 text-xs"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1">
                      <span>مسافة (سم):</span>
                      <input
                        type="number"
                        step="0.5"
                        min={0.2}
                        max={3}
                        value={cutGapCm}
                        onChange={(e) => setCutGapCm(Math.max(0.2, Math.min(3, Number(e.target.value) || 0.5)))}
                        className="w-12 rounded border border-[var(--border)] bg-[var(--background)] px-1 py-0.5 text-xs"
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 border border-[var(--border)] rounded-lg px-1 py-0.5">
                      <button type="button" onClick={() => setCutZoom((z) => Math.max(0.5, Math.round((z - 0.15) * 100) / 100))} className="px-1.5 cursor-pointer">−</button>
                      <span className="text-[10px] font-mono w-9 text-center">{Math.round(cutZoom * 100)}%</span>
                      <button type="button" onClick={() => setCutZoom((z) => Math.min(2.0, Math.round((z + 0.15) * 100) / 100))} className="px-1.5 cursor-pointer">+</button>
                      <button type="button" onClick={() => setCutZoom(1)} className="px-1 text-[10px] cursor-pointer">ملاءمة</button>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadCutPlanSvg}
                      disabled={activePlan.totalPiecesCount === 0}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      ⬇ تحميل خطة القص (SVG)
                    </button>
                  </div>
                </div>

                {/* Oversized Warning Banner */}
                {activePlan.oversizedCount > 0 && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-900 dark:text-rose-200 font-semibold">
                    ⚠️ تحذير: توجد {activePlan.oversizedCount} قطعة يتجاوز عرضها عرض القماش المتاح ({activePlan.usableWidthCm} سم)! يُنصح بالتحويل إلى «طبقة واحدة (مفتوح)» أو اختيار قماش أعرض.
                  </div>
                )}

                {allowRotate90 && !oneWayFabric && (
                  <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-900 dark:text-amber-200">
                    ملاحظة: تفعيل التدوير 90° يغيّر اتجاه خط النسيج (Grainline) لبعض القطع.
                  </div>
                )}

                {/* Visual Cut Plan SVG + Compact Copies List */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 flex-1 min-h-[380px]">
                  <div className="lg:col-span-8 rounded-xl border border-[var(--border)] bg-white p-3 overflow-auto max-h-[60vh]">
                    {activePlan.totalPiecesCount === 0 ? (
                      <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                        لا توجد قطع مطلوبة لمادة «{activePlan.materialLabelAr}»
                      </div>
                    ) : (
                      <div style={{ width: `${Math.round(cutZoom * 100)}%`, minWidth: '100%' }}>
                        <div dangerouslySetInnerHTML={{ __html: activePlan.svg }} />
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 flex flex-col gap-2 max-h-[60vh] overflow-y-auto">
                    <div className="text-xs font-bold">
                      قائمة القطع الموضوعة ({activePlan.placedCopies.length})
                    </div>
                    <div className="text-[10px] text-[var(--muted-foreground)] bg-[var(--background)] border border-[var(--border)] rounded-lg p-2">
                      تقدير إرشادي: في أقمشة الدانتيل أو النقوش الكبيرة أو الذيول العريضة يُفضّل إضافة هامش أمان إضافي قبل الشراء.
                    </div>
                    <div className="space-y-1.5">
                      {activePlan.placedCopies.map((cp) => (
                        <div
                          key={cp.id}
                          className={`p-2 rounded-lg border text-[11px] ${
                            cp.exceedsWidth
                              ? 'border-rose-500/40 bg-rose-500/10'
                              : 'border-[var(--border)] bg-[var(--background)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 font-semibold">
                            <span className="truncate">{cp.nameAr}</span>
                            <span className="font-mono text-[10px] shrink-0" dir="ltr">
                              {cp.widthCm}×{cp.heightCm} cm
                            </span>
                          </div>
                          <div className="text-[10px] text-[var(--muted-foreground)] mt-0.5">
                            {cp.copyLabelAr} · {cp.layerNoteAr}
                            {cp.exceedsWidth ? ' · ⚠️ تجاوز العرض' : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      ) : activeTab === 'guide' ? (
        <div className="flex-1 flex flex-col p-3 min-h-0 overflow-y-auto overflow-x-hidden">
          <SewingGuidePanel
            parts={placedParts}
            seamAllowanceCm={seamAllowanceCm}
            splitCorsetPanels={splitCorsetPanels}
            connectionRows={connectionRows}
            onBackToAssemble={() => setActiveTab('assemble')}
            onTryTemplate={() => {
              setSidebarFilter('templates');
              setActiveTab('assemble');
            }}
          />
        </div>
      ) : (
        /* TAB 3: 1:1 Tiled A4 / A3 / A0 Print & PDF */
        <div className="flex-1 flex flex-col gap-3 p-3 min-h-0 overflow-y-auto overflow-x-hidden">
          {!printJob ? (
            <div className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] flex items-center justify-center p-6">
              <div className="max-w-md w-full rounded-xl border border-[var(--border)] bg-[var(--background)] p-5 text-center space-y-3">
                <div className="w-10 h-10 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-lg">
                  🖨️
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[var(--foreground)]">طباعة الباترون بمقياس حقيقي 1:1</h3>
                  <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                    هنا يتم تقسيم الباترون تلقائياً على صفحات A4 أو A3 أو A0 جاهزة للطباعة واللصق.
                  </p>
                </div>
                <ul className="text-[11px] text-[var(--muted-foreground)] text-right space-y-1 bg-[var(--card)] rounded-lg border border-[var(--border)] p-3">
                  <li>• تقسيم مرقّم للصفحات مع علامات مطابقة ومربع معايرة 10×10 سم</li>
                  <li>• تخطي الصفحات الفارغة لتوفير الورق</li>
                  <li>• خريطة لصق شاملة وجدول القص في صفحة واحدة</li>
                </ul>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('assemble')}
                    className="px-4 py-2 rounded-lg bg-[var(--primary)] hover:opacity-95 text-[var(--primary-foreground)] text-xs font-semibold cursor-pointer"
                  >
                    → العودة إلى التجميع والقياس
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSidebarFilter('templates');
                      setActiveTab('assemble');
                    }}
                    className="px-3.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-semibold cursor-pointer"
                  >
                    جرّب قالباً جاهزاً
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Settings & Export Actions Bar */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center gap-1.5">
                    <span className="font-semibold">الورق:</span>
                    <select
                      value={printFormat}
                      onChange={(e) => setPrintFormat(e.target.value as PrintPaperFormat)}
                      className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs"
                    >
                      <option value="A4">A4 (210×297 مم)</option>
                      <option value="A3">A3 (297×420 مم)</option>
                      <option value="A0">A0 (841×1189 مم)</option>
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <span className="font-semibold">الهامش:</span>
                    <select
                      value={printMarginMm}
                      onChange={(e) => setPrintMarginMm(Number(e.target.value) as 10 | 15)}
                      className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs"
                    >
                      <option value={10}>10 مم</option>
                      <option value={15}>15 مم</option>
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <span className="font-semibold">هامش الخياطة:</span>
                    <select
                      value={seamAllowanceCm}
                      onChange={(e) => setSeamAllowanceCm(Number(e.target.value))}
                      className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs"
                    >
                      <option value={0}>0 سم</option>
                      <option value={1}>1 سم</option>
                      <option value={1.5}>1.5 سم</option>
                      <option value={2}>2 سم</option>
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipEmptyPages}
                      onChange={(e) => setSkipEmptyPages(e.target.checked)}
                    />
                    <span>تخطي الصفحات الفارغة</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeOverviewPage}
                      onChange={(e) => setIncludeOverviewPage(e.target.checked)}
                    />
                    <span>تضمين خريطة اللصق وجدول القص</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={splitCorsetPanels}
                      onChange={(e) => setSplitCorsetPanels(e.target.checked)}
                    />
                    <span>فصل لوحات الكورسيه للقص</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeCutPlanInPrint}
                      onChange={(e) => setIncludeCutPlanInPrint(e.target.checked)}
                    />
                    <span>تضمين خطة القص كصفحة إضافية</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrintViaIframe}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                  >
                    🖨️ طباعة / حفظ كـ PDF ({printJob.totalPrintedPages} صفحة)
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPrintHtml}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-xs font-semibold cursor-pointer"
                  >
                    ⬇ تحميل ملف طباعة (HTML)
                  </button>
                </div>
              </div>

              {/* Status & 100% Scale Calibration Notice */}
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950 dark:text-emerald-200">
                <div className="flex flex-wrap items-center gap-3 font-semibold">
                  <span>الصفحات المطبوعة: {printJob.totalPrintedPages}</span>
                  <span>الشبكة: {printJob.rows} صفوف × {printJob.cols} أعمدة</span>
                  <span>حجم اللوح: {printJob.sheetWidthCm} × {printJob.sheetHeightCm} سم</span>
                </div>
                <div className="text-[11px] font-bold">
                  اختر في الطابعة: الحجم الفعلي / 100% — وقِس مربع 10×10 سم بالمسطرة قبل القص
                </div>
              </div>

              {/* Thumbnails + Enlarged Preview */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 flex-1 min-h-[420px]">
                <div className="lg:col-span-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 space-y-2 max-h-[65vh] overflow-y-auto">
                  <div className="text-xs font-bold">صفحات الطباعة (اضغط للمعاينة)</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
                    {printJob.overviewSvg && (
                      <button
                        type="button"
                        onClick={() => setPreviewPageKey('overview')}
                        className={`p-1.5 rounded-lg border text-right space-y-1 cursor-pointer ${
                          previewPageKey === 'overview'
                            ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-400'
                            : 'border-[var(--border)] hover:bg-[var(--secondary)]'
                        }`}
                      >
                        <div
                          className="w-full aspect-[210/297] bg-white rounded border border-slate-200 overflow-hidden [&>svg]:w-full [&>svg]:h-full"
                          dangerouslySetInnerHTML={{ __html: printJob.overviewSvg }}
                        />
                        <div className="text-[10px] font-bold text-center">صفحة 0 · خريطة اللصق</div>
                      </button>
                    )}
                    {printJob.printedTiles.map((tile) => (
                      <button
                        key={tile.code}
                        type="button"
                        onClick={() => setPreviewPageKey(tile.code)}
                        className={`p-1.5 rounded-lg border text-right space-y-1 cursor-pointer ${
                          previewPageKey === tile.code
                            ? 'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-400'
                            : 'border-[var(--border)] hover:bg-[var(--secondary)]'
                        }`}
                      >
                        <div
                          className="w-full aspect-[210/297] bg-white rounded border border-slate-200 overflow-hidden [&>svg]:w-full [&>svg]:h-full"
                          dangerouslySetInnerHTML={{ __html: tile.svg }}
                        />
                        <div className="text-[10px] font-bold text-center">
                          {tile.code}{tile.hasCalibrationSquare ? ' · 10×10' : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Enlarged Page Preview */}
                <div className="lg:col-span-8 rounded-xl border border-[var(--border)] bg-slate-100 dark:bg-zinc-900 p-3 flex flex-col items-center justify-start overflow-auto max-h-[65vh]">
                  {(() => {
                    const activeSvg =
                      previewPageKey === 'overview' && printJob.overviewSvg
                        ? printJob.overviewSvg
                        : printJob.printedTiles.find((t) => t.code === previewPageKey)?.svg ||
                          printJob.overviewSvg ||
                          printJob.printedTiles[0]?.svg ||
                          '';
                    return (
                      <div
                        className="w-full max-w-[540px] bg-white shadow-md rounded border border-slate-300 overflow-hidden [&>svg]:w-full [&>svg]:h-auto"
                        dangerouslySetInnerHTML={{ __html: activeSvg }}
                      />
                    );
                  })()}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      <CustomerManager
        open={customersModalOpen}
        onClose={() => setCustomersModalOpen(false)}
        initialMeasurements={targetMeas}
        onApplyCustomer={(customer) => {
          setActiveCustomerName(customer.name);
          setActiveCustomerModified(false);
          applyTargetMeasurements({ ...customer.measurements });
        }}
      />
    </div>
  );
};

export default PatternAssembler;
