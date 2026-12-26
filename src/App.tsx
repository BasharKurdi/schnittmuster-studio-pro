import { useEffect, useRef, useState } from 'react';
import { initStudio } from './studioEngine';
import { PhotoPatternModal } from './components/PhotoPatternModal';
import { PatternAssembler, type AssemblerInitialPayload } from './components/PatternAssembler';
import { WorkspacePanel } from './components/WorkspacePanel';
import { ExtractedPatternPlan } from './studio/photoPattern';
import { SIZE_PRESETS } from './studio/i18n';

const UI_CHROME = {
  ar: {
    params: 'الإعدادات',
    exportBtn: 'تصدير',
    exportGroupPdf: 'ملفات الطباعة والبروجكتور',
    exportGroupCad: 'ملفات CAD والمتجهات',
    menuTitle: 'الاستوديو',
    themeLight: 'الوضع الفاتح',
    themeDark: 'الوضع الداكن',
    langLabel: 'اللغة',
    cadTools: 'أدوات الرسم',
    cadOptions: 'خيارات الشبكة واللوحة',
    legendTitle: 'دليل الخطوط والطبقات',
    close: 'إغلاق',
    garmentSection: 'نوع القطعة',
    photoBtn: 'من صورة',
    photoMenuAction: 'استخراج من صورة (جاكيت / أي قطعة)',
    tabsShort: {
      pattern: 'الباترون',
      nesting: 'القص',
      guide: 'الخياطة',
      measure: 'المقاسات',
      business: 'الأتيليه',
    },
  },
  de: {
    params: 'Parameter',
    exportBtn: 'Export',
    exportGroupPdf: 'Druck & Beamer',
    exportGroupCad: 'CAD & Vektor',
    menuTitle: 'Studio',
    themeLight: 'Helles Design',
    themeDark: 'Dunkles Design',
    langLabel: 'Sprache',
    cadTools: 'CAD-Werkzeuge',
    cadOptions: 'Raster & Zeichenfläche',
    legendTitle: 'Linien & Ebenen',
    close: 'Schließen',
    garmentSection: 'Schnittmodell',
    photoBtn: 'Foto → Schnitt',
    photoMenuAction: 'Aus Foto extrahieren (Jacke & mehr)',
    tabsShort: {
      pattern: 'Schnitt',
      nesting: 'Stoff',
      guide: 'Nähen',
      measure: 'Maße',
      business: 'Atelier',
    },
  },
} as const;

export default function App() {
  const [dark, setDark] = useState(false);
  const [lang, setLang] = useState<'ar' | 'de'>('ar');
  const [sidebarOpenDesktop, setSidebarOpenDesktop] = useState(true);
  const [drawerOpenMobile, setDrawerOpenMobile] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [studioMenuOpen, setStudioMenuOpen] = useState(false);
  const [cadDockOpenMobile, setCadDockOpenMobile] = useState(false);
  const [cadOptsOpen, setCadOptsOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [assemblerOpen, setAssemblerOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [workspaceInitialTab, setWorkspaceInitialTab] = useState<'archive' | 'calendar' | 'catalog'>('archive');
  const [pendingAssemblyPayload, setPendingAssemblyPayload] = useState<AssemblerInitialPayload | null>(null);
  const [liveMeasurements, setLiveMeasurements] = useState<Record<string, number>>(() => ({ ...SIZE_PRESETS.M }));
  const [liveSize, setLiveSize] = useState<string>('M');

  const exportWrapRef = useRef<HTMLDivElement>(null);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const cadOptsWrapRef = useRef<HTMLDivElement>(null);
  const cadOptsPopoverRef = useRef<HTMLDivElement>(null);
  const legendWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cleanup = initStudio();
    return cleanup;
  }, []);

  useEffect(() => {
    const onLangChange = (e: Event) => {
      const next = (e as CustomEvent<'ar' | 'de'>).detail;
      if (next === 'ar' || next === 'de') setLang(next);
    };
    const onCloseDrawer = () => setDrawerOpenMobile(false);
    const onStateSnapshot = (e: Event) => {
      const detail = (e as CustomEvent<{ m?: Record<string, number>; activeSize?: string }>).detail;
      if (detail?.m) setLiveMeasurements(detail.m);
      if (typeof detail?.activeSize === 'string') setLiveSize(detail.activeSize);
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (exportWrapRef.current && !exportWrapRef.current.contains(target)) setExportMenuOpen(false);
      if (menuWrapRef.current && !menuWrapRef.current.contains(target)) setStudioMenuOpen(false);
      if (
        cadOptsWrapRef.current &&
        !cadOptsWrapRef.current.contains(target) &&
        (!cadOptsPopoverRef.current || !cadOptsPopoverRef.current.contains(target))
      ) {
        setCadOptsOpen(false);
      }
      if (legendWrapRef.current && !legendWrapRef.current.contains(target)) setLegendOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportMenuOpen(false);
        setStudioMenuOpen(false);
        setCadOptsOpen(false);
        setLegendOpen(false);
        setDrawerOpenMobile(false);
        setPhotoModalOpen(false);
      }
    };
    window.addEventListener('studio:langchange', onLangChange);
    window.addEventListener('studio:close-drawer', onCloseDrawer);
    window.addEventListener('studio:state-snapshot', onStateSnapshot);
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('studio:langchange', onLangChange);
      window.removeEventListener('studio:close-drawer', onCloseDrawer);
      window.removeEventListener('studio:state-snapshot', onStateSnapshot);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const toggleTheme = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      document.documentElement.classList.toggle('light', !next);
      window.dispatchEvent(new Event('themechange'));
      return next;
    });
  };

  const toggleSidebar = () => {
    if (window.innerWidth < 1024) {
      setDrawerOpenMobile((v) => !v);
    } else {
      setSidebarOpenDesktop((v) => {
        const next = !v;
        setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
        return next;
      });
    }
  };

  const ui = UI_CHROME[lang];

  return (
    <>
      {/* Sleek 3-Zone Top Bar (52px) */}
      <header className="shrink-0 h-13 border-b border-[var(--border)] bg-[var(--card)] px-3 sm:px-5 flex items-center justify-between gap-4 z-30">
        {/* Zone 1: Sidebar Toggle + Clean Single-Line Wordmark */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={toggleSidebar}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors shrink-0 cursor-pointer"
            title={ui.params}
            aria-label={ui.params}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <line x1="4" y1="7" x2="20" y2="7" />
              <line x1="4" y1="12" x2="14" y2="12" />
              <line x1="4" y1="17" x2="18" y2="17" />
            </svg>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/icons/logo.jpg"
              alt="الكردي للخياطة"
              className="w-8 h-8 rounded-md object-cover border border-[var(--border)] bg-white shrink-0"
            />
            <h1
              id="appTitle"
              className="hidden sm:block text-sm sm:text-[15px] font-semibold tracking-tight text-[var(--foreground)] whitespace-nowrap truncate"
            >
              الكردي للخياطة
            </h1>
            <span id="appSubtitle" className="hidden" aria-hidden="true" />
          </div>
        </div>

        {/* Zone 2: Clean Desktop Workspace Navigation */}
        <nav
          id="stageTabs"
          className="hidden lg:flex items-center gap-1 min-w-0"
          role="tablist"
          aria-label="Workspace Views"
        >
          <button type="button" data-view="pattern" className="stage-tab whitespace-nowrap shrink-0" />
          <button type="button" data-view="nesting" className="stage-tab whitespace-nowrap shrink-0" />
          <button type="button" data-view="guide" className="stage-tab whitespace-nowrap shrink-0" />
          <button type="button" data-view="measure" className="stage-tab whitespace-nowrap shrink-0" />
          <button type="button" data-view="business" className="stage-tab whitespace-nowrap shrink-0" />
          <span className="h-4 w-px bg-[var(--border)] mx-1 shrink-0" aria-hidden="true" />
          <button
            type="button"
            onClick={() => {
              setWorkspaceOpen(false);
              setAssemblerOpen(true);
            }}
            className="h-8 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 text-[var(--primary)] bg-[var(--primary)]/10 hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] transition-colors cursor-pointer"
          >
            {lang === 'de' ? 'Baukasten' : 'مُجمّع الباترون'}
          </button>
          <button
            type="button"
            onClick={() => {
              setAssemblerOpen(false);
              setWorkspaceOpen(true);
            }}
            className="h-8 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 text-[var(--foreground)]/80 hover:bg-[var(--secondary)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            {lang === 'de' ? 'Archiv & Termine' : 'الأرشيف والمواعيد'}
          </button>
          <a
            href="/trainer"
            className="h-8 px-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] inline-flex items-center transition-colors"
          >
            {lang === 'de' ? 'Trainer' : 'ورشة الأجزاء'}
          </a>
        </nav>

        {/* Zone 3: 1 Primary CTA (Export) + 1 Quiet Studio Menu */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setWorkspaceOpen(false);
              setAssemblerOpen(true);
            }}
            className="lg:hidden h-9 px-2.5 rounded-lg text-xs font-semibold border border-[var(--primary)]/35 bg-[var(--primary)]/10 text-[var(--primary)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'de' ? 'Baukasten' : 'مُجمّع الباترون'}
          </button>
          <button
            type="button"
            onClick={() => {
              setAssemblerOpen(false);
              setWorkspaceOpen(true);
            }}
            className="lg:hidden h-9 px-2.5 rounded-lg text-xs font-semibold border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'de' ? 'Archiv' : 'الأرشيف'}
          </button>
          {/* Export & Beamer Popover Trigger */}
          <div className="relative" ref={exportWrapRef}>
            <button
              type="button"
              onClick={() => {
                setExportMenuOpen((v) => !v);
                setStudioMenuOpen(false);
              }}
              aria-expanded={exportMenuOpen}
              className="h-9 px-3.5 rounded-lg text-xs font-medium bg-[var(--primary)] text-[var(--primary-foreground)] hover:opacity-92 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>{ui.exportBtn}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="opacity-80">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            <div
              className={`${
                exportMenuOpen ? 'block' : 'hidden'
              } absolute end-0 mt-2 w-64 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xl p-2 space-y-1.5 z-50 text-xs`}
            >
              <div className="px-2.5 pt-1 text-[11px] font-medium text-[var(--muted-foreground)]">{ui.exportGroupPdf}</div>
              <button
                id="btnLiveBeamer"
                type="button"
                onClick={() => setExportMenuOpen(false)}
                className="w-full px-2.5 py-2 rounded-lg text-start font-medium text-[var(--primary)] bg-[var(--primary)]/8 hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] transition-colors flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                  </svg>
                  <span id="lblLiveBeamerBtn" />
                </span>
                <span className="font-mono text-[10px] opacity-75">1:1</span>
              </button>

              <button
                id="btnExportA4"
                type="button"
                onClick={() => setExportMenuOpen(false)}
                className="w-full px-2.5 py-2 rounded-lg text-start font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors flex items-center justify-between cursor-pointer"
              >
                <span>PDF A4</span>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)]">210×297</span>
              </button>
              <button
                id="btnExportA0"
                type="button"
                onClick={() => setExportMenuOpen(false)}
                className="w-full px-2.5 py-2 rounded-lg text-start font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors flex items-center justify-between cursor-pointer"
              >
                <span>PDF A0</span>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)]">841×1189</span>
              </button>
              <button
                id="btnExportBeamer"
                type="button"
                onClick={() => setExportMenuOpen(false)}
                className="w-full px-2.5 py-2 rounded-lg text-start font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] transition-colors flex items-center justify-between cursor-pointer"
              />
              <label className="px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-[var(--muted-foreground)] hover:bg-[var(--secondary)]/60 cursor-pointer select-none">
                <span id="lblBeamerDark" />
                <input id="optBeamerDark" type="checkbox" defaultChecked className="accent-[var(--primary)]" />
              </label>

              <div className="border-t border-[var(--border)] my-1" />
              <div className="px-2.5 pt-0.5 text-[11px] font-medium text-[var(--muted-foreground)]">{ui.exportGroupCad}</div>
              <div className="grid grid-cols-2 gap-1.5 px-1 pb-0.5">
                <button
                  id="btnExportSVG"
                  type="button"
                  onClick={() => setExportMenuOpen(false)}
                  className="py-2 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-medium text-center transition-colors cursor-pointer"
                >
                  SVG 1:1
                </button>
                <button
                  id="btnExportDXF"
                  type="button"
                  onClick={() => setExportMenuOpen(false)}
                  className="py-2 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-medium text-center transition-colors cursor-pointer"
                >
                  DXF CAD
                </button>
              </div>
              <button
                id="btnExportAamaDXF"
                type="button"
                onClick={() => setExportMenuOpen(false)}
                className="w-full py-2 px-2.5 rounded-lg border border-[var(--primary)]/30 bg-[var(--primary)]/8 hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] text-[var(--primary)] font-medium text-center transition-colors cursor-pointer flex items-center justify-between"
              >
                <span>DXF AAMA / ASTM</span>
                <span className="text-[10px] opacity-80">CLO3D · Gerber</span>
              </button>
            </div>
          </div>

          {/* Studio Overflow Menu (Projects, Share, Touch Mode, Theme, Language) */}
          <div className="relative" ref={menuWrapRef}>
            <button
              type="button"
              onClick={() => {
                setStudioMenuOpen((v) => !v);
                setExportMenuOpen(false);
              }}
              aria-expanded={studioMenuOpen}
              aria-label={ui.menuTitle}
              title={ui.menuTitle}
              className="w-9 h-9 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="12" cy="5" r="1.2" fill="currentColor" />
                <circle cx="12" cy="12" r="1.2" fill="currentColor" />
                <circle cx="12" cy="19" r="1.2" fill="currentColor" />
              </svg>
            </button>

            <div
              className={`${
                studioMenuOpen ? 'block' : 'hidden'
              } absolute end-0 mt-2 w-60 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xl p-2 space-y-1 z-50 text-xs`}
            >
              <button
                type="button"
                onClick={() => {
                  setStudioMenuOpen(false);
                  setPhotoModalOpen(true);
                }}
                className="w-full px-2.5 py-2 rounded-lg text-start font-medium text-[var(--primary)] bg-[var(--primary)]/8 hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
                <span className="truncate">{ui.photoMenuAction}</span>
              </button>

              <div className="border-t border-[var(--border)] my-1" />

              <button
                id="btnProjectsModal"
                type="button"
                onClick={() => setStudioMenuOpen(false)}
                className="w-full px-2.5 py-2 rounded-lg text-start font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-[var(--muted-foreground)] shrink-0">
                  <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                  <polyline points="17 21 17 13 7 13 7 21" />
                  <polyline points="7 3 7 8 15 8" />
                </svg>
                <span id="lblBtnProjects" />
              </button>

              <button
                id="btnShareLink"
                type="button"
                onClick={() => setStudioMenuOpen(false)}
                className="w-full px-2.5 py-2 rounded-lg text-start font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-[var(--muted-foreground)] shrink-0">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                </svg>
                <span id="lblBtnShare" />
              </button>

              <button
                id="btnTableMode"
                type="button"
                className="w-full px-2.5 py-2 rounded-lg text-start font-medium text-[var(--foreground)] bg-transparent hover:bg-[var(--secondary)] flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="opacity-75 shrink-0">
                  <rect x="4" y="2" width="16" height="20" rx="2" ry="2" />
                  <line x1="12" y1="18" x2="12.01" y2="18" />
                </svg>
                <span id="lblBtnTable" />
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className="w-full px-2.5 py-2 rounded-lg text-start font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                {dark ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-[var(--muted-foreground)] shrink-0">
                    <circle cx="12" cy="12" r="5" />
                    <line x1="12" y1="1" x2="12" y2="3" />
                    <line x1="12" y1="21" x2="12" y2="23" />
                    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                    <line x1="1" y1="12" x2="3" y2="12" />
                    <line x1="21" y1="12" x2="23" y2="12" />
                    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-[var(--muted-foreground)] shrink-0">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                )}
                <span>{dark ? ui.themeLight : ui.themeDark}</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Workspace Container */}
      <main className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Mobile/Tablet Backdrop for Parameter Drawer */}
        <div
          onClick={() => setDrawerOpenMobile(false)}
          className={`${
            drawerOpenMobile ? 'block' : 'hidden'
          } lg:hidden fixed inset-0 z-30 bg-black/40 backdrop-blur-[2px] transition-opacity`}
          aria-hidden="true"
        />

        {/* Calm, Hairline-Divided Parameter Sidebar (Desktop inline collapsible / Mobile slide-over drawer) */}
        <aside
          id="controlsPanel"
          className={`${
            drawerOpenMobile ? 'fixed inset-y-0 start-0 z-40 flex shadow-2xl' : 'hidden'
          } ${
            sidebarOpenDesktop
              ? 'lg:static lg:z-auto lg:flex lg:shadow-none lg:w-[310px] xl:w-[330px] lg:border-e'
              : 'lg:hidden'
          } w-[min(340px,88vw)] shrink-0 border-[var(--border)] bg-[var(--sidebar)] flex-col min-h-0`}
        >
          {/* Mobile Drawer Header */}
          <div className="lg:hidden shrink-0 h-13 px-4 border-b border-[var(--border)] flex items-center justify-between">
            <span className="text-sm font-semibold text-[var(--foreground)]">{ui.params}</span>
            <button
              type="button"
              onClick={() => setDrawerOpenMobile(false)}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] cursor-pointer"
              aria-label={ui.close}
            >
              ✕
            </button>
          </div>

          <div className="flex-1 overflow-y-auto custom-scroll divide-y divide-[var(--border)]">
            {/* Section 1: Garment Model */}
            <section className="px-4 py-3.5 space-y-2.5">
              <div className="text-xs font-medium text-[var(--muted-foreground)]">{ui.garmentSection}</div>
              <nav id="garmentTabs" className="grid grid-cols-3 gap-1.5" aria-label="Garments">
                <button data-garment="tshirt" type="button" className="garment-tab" />
                <button data-garment="skirt" type="button" className="garment-tab" />
                <button data-garment="pants" type="button" className="garment-tab" />
                <button data-garment="dress" type="button" className="garment-tab" />
                <button data-garment="abaya" type="button" className="garment-tab" />
                <button data-garment="shirt" type="button" className="garment-tab" />
              </nav>
            </section>

            {/* Section 2: Sizes & Multi-Size Grading */}
            <section className="px-4 py-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 id="lblStdSizes" className="text-xs font-medium text-[var(--muted-foreground)]" />
                <button id="btnResetSizes" type="button" className="text-xs text-[var(--link)] hover:underline cursor-pointer" />
              </div>

              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[var(--surface-subtle)] text-xs">
                <button id="btnGroupAdult" type="button" className="py-1.5 rounded-md font-medium transition-colors cursor-pointer" />
                <button id="btnGroupKids" type="button" className="py-1.5 rounded-md font-medium transition-colors cursor-pointer" />
              </div>

              <div id="sizePresets" className="grid grid-cols-6 gap-1" dir="ltr" />

              {/* Multi-Size Grading */}
              <div className="pt-1 space-y-2">
                <label className="flex items-center justify-between gap-2 text-xs cursor-pointer select-none">
                  <span className="inline-flex items-center gap-2 text-[var(--foreground)]">
                    <input id="optMultiSize" type="checkbox" className="accent-[var(--primary)] rounded" />
                    <span id="lblMultiSize" />
                  </span>
                  <span id="multiSizeCountBadge" className="hidden font-mono text-[11px] font-semibold text-[var(--primary)]" />
                </label>
                <div id="multiSizePills" className="hidden flex flex-wrap gap-1" dir="ltr" />
              </div>

              {/* Saved Profile Selector */}
              <div className="flex items-center gap-2 pt-1">
                <select
                  id="quickProfileSelect"
                  className="flex-1 min-w-0 h-8 text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] px-2.5"
                />
                <button
                  id="btnOpenMeasureTab"
                  type="button"
                  className="h-8 px-2.5 rounded-lg text-xs font-medium border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--secondary)] shrink-0 whitespace-nowrap cursor-pointer"
                />
              </div>
            </section>

            {/* Section 3: Body Measurements (Open by default for immediate utility) */}
            <details open className="group">
              <summary className="px-4 py-3 flex items-center justify-between text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-subtle)]/60 transition-colors">
                <span id="lblBodyMeas" />
                <div className="flex items-center gap-2">
                  <span id="activeSizeLabel" className="text-xs font-mono font-normal text-[var(--muted-foreground)]" />
                  <svg className="acc-chevron w-3.5 h-3.5 text-[var(--muted-foreground)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </div>
              </summary>
              <div id="measurementsContainer" className="px-4 pb-4 pt-1 space-y-3" />
            </details>

            {/* Section 4: Fabric Intelligence (Collapsed by default, shows live ease value) */}
            <details className="group">
              <summary className="px-4 py-3 flex items-center justify-between text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-subtle)]/60 transition-colors">
                <span id="lblFabricIntel" />
                <div className="flex items-center gap-2">
                  <span id="fabricEaseBadge" className="font-mono text-xs font-normal text-[var(--muted-foreground)]" dir="ltr" />
                  <svg className="acc-chevron w-3.5 h-3.5 text-[var(--muted-foreground)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </div>
              </summary>
              <div className="px-4 pb-4 pt-1 space-y-2.5">
                <div id="fabricTypeGrid" className="grid grid-cols-2 gap-1.5" />
                <p id="fabricHintText" className="text-xs text-[var(--muted-foreground)] leading-relaxed" />
              </div>
            </details>

            {/* Section 5: Style & Modular Add-ons (Collapsed by default) */}
            <details className="group">
              <summary className="px-4 py-3 flex items-center justify-between text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-subtle)]/60 transition-colors">
                <span id="lblMixMatch" />
                <svg className="acc-chevron w-3.5 h-3.5 text-[var(--muted-foreground)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </summary>
              <div className="px-4 pb-4 pt-1 space-y-3.5">
                <div id="styleOptionsContainer" className="space-y-3" />
                <div className="pt-3 border-t border-[var(--border)] space-y-3">
                  <div id="lblModularAddons" className="text-xs font-medium text-[var(--muted-foreground)]" />
                  <div id="modularOptionsContainer" className="space-y-3" />
                </div>
              </div>
            </details>

            {/* Section 6: Posture & Fit Corrections (Collapsed by default) */}
            <details className="group">
              <summary className="px-4 py-3 flex items-center justify-between text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-subtle)]/60 transition-colors">
                <span id="lblFitCorr" />
                <div className="flex items-center gap-2">
                  <span id="fitCorrBadge" className="hidden font-mono text-[11px] font-semibold text-[var(--primary)]" />
                  <svg className="acc-chevron w-3.5 h-3.5 text-[var(--muted-foreground)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </div>
              </summary>
              <div id="postureContainer" className="px-4 pb-4 pt-1 space-y-3" />
            </details>

            {/* Section 7: Seam Allowances & Display Options (Collapsed by default) */}
            <details className="group">
              <summary className="px-4 py-3 flex items-center justify-between text-xs font-semibold text-[var(--foreground)] hover:bg-[var(--surface-subtle)]/60 transition-colors">
                <span id="lblAllowances" />
                <svg className="acc-chevron w-3.5 h-3.5 text-[var(--muted-foreground)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </summary>
              <div className="px-4 pb-4 pt-1 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label id="lblSeamAllow" htmlFor="seamAllowance" className="text-[var(--muted-foreground)]" />
                    <span id="seamAllowanceVal" className="font-mono tabular-nums font-medium" dir="ltr">
                      1.0 cm
                    </span>
                  </div>
                  <input id="seamAllowance" type="range" min="0" max="2.5" step="0.5" defaultValue="1.0" className="w-full" />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label id="lblHemAllow" htmlFor="hemAllowance" className="text-[var(--muted-foreground)]" />
                    <span id="hemAllowanceVal" className="font-mono tabular-nums font-medium" dir="ltr">
                      2.5 cm
                    </span>
                  </div>
                  <input id="hemAllowance" type="range" min="0" max="5" step="0.5" defaultValue="2.5" className="w-full" />
                </div>
                <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer select-none text-[var(--foreground)]">
                    <input id="optShowSeam" type="checkbox" defaultChecked className="accent-[var(--primary)] rounded" />
                    <span id="lblOptSeam" />
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer select-none text-[var(--foreground)]">
                    <input id="optShowMarks" type="checkbox" defaultChecked className="accent-[var(--primary)] rounded" />
                    <span id="lblOptMarks" />
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer select-none text-[var(--foreground)]">
                    <input id="optShowDims" type="checkbox" defaultChecked className="accent-[var(--primary)] rounded" />
                    <span id="lblOptDims" />
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer select-none text-[var(--foreground)]">
                    <input id="optShowA4" type="checkbox" defaultChecked className="accent-[var(--primary)] rounded" />
                    <span id="lblOptA4" />
                  </label>
                </div>
              </div>
            </details>

            {/* Quiet Tabular Live Summary Strip */}
            <section className="px-4 py-3.5 bg-[var(--surface-subtle)]/50 space-y-2 text-xs">
              <div id="lblSummaryTitle" className="font-medium text-[var(--muted-foreground)]" />
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                <div>
                  <div id="lblPieces" className="text-[11px] text-[var(--muted-foreground)]" />
                  <div id="infoPiecesCount" className="font-mono font-medium text-[var(--foreground)]">–</div>
                </div>
                <div>
                  <div id="lblSheet" className="text-[11px] text-[var(--muted-foreground)]" />
                  <div id="infoSheetSize" className="font-mono font-medium text-[var(--foreground)]" dir="ltr">–</div>
                </div>
                <div>
                  <div id="lblPages" className="text-[11px] text-[var(--muted-foreground)]" />
                  <div id="infoA4Pages" className="font-mono font-medium text-[var(--foreground)]">–</div>
                </div>
                <div>
                  <div id="lblFabric" className="text-[11px] text-[var(--muted-foreground)]" />
                  <div id="infoFabric" className="font-mono font-semibold text-[var(--primary)]">–</div>
                </div>
              </div>
            </section>
          </div>
        </aside>

        {/* Main Workspace Stage (6 Views, Full-Bleed Canvas) */}
        <section id="previewPanel" className="flex-1 flex flex-col min-w-0 min-h-0 bg-[var(--content)] relative">
          {/* VIEW 1: SERENE 2D PATTERN DRAFTING CANVAS */}
          <div id="view-pattern" className="stage-view flex-1 flex flex-col min-h-0 relative overflow-hidden">
            <div id="viewport" dir="ltr" className="flex-1 relative overflow-hidden canvas-grab select-none min-h-0">
              <svg id="patternSvg" className="w-full h-full block" xmlns="http://www.w3.org/2000/svg" />

              {/* Floating Top-Start: Quiet Sheet Info & Coordinates + Selected Piece Quick Actions */}
              <div className="absolute top-3 start-3 z-20 flex flex-col items-start gap-1.5 max-w-[calc(100%-156px)] sm:max-w-[54%] pointer-events-none">
                <div
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  className="hidden"
                >
                  <span id="canvasTitle" className="font-medium text-[var(--foreground)] truncate" />
                  <span
                    id="selectedPieceBadge"
                    className="hidden items-center text-[var(--primary)] font-medium whitespace-nowrap shrink-0 before:content-['·'] before:mx-1.5 before:text-[var(--muted-foreground)]"
                  />
                  <span
                    id="cursorCoordBadge"
                    dir="ltr"
                    className="hidden md:inline font-mono text-[11px] text-[var(--muted-foreground)] whitespace-nowrap shrink-0 border-s border-[var(--border)] ps-2"
                  >
                    X: 0.0 · Y: 0.0 cm
                  </span>
                </div>
                <div
                  id="selectedPieceQuickBar"
                  dir="rtl"
                  className="hidden items-center gap-1 glass-panel border border-[var(--border)] rounded-lg p-1 text-[11px] pointer-events-auto"
                >
                  <button
                    id="btnQuickScaleUp"
                    type="button"
                    title="تكبير القطعة +5%"
                    className="px-2 py-1 rounded-md hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono font-medium cursor-pointer"
                  >
                    +5%
                  </button>
                  <button
                    id="btnQuickScaleDown"
                    type="button"
                    title="تصغير القطعة -5%"
                    className="px-2 py-1 rounded-md hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono font-medium cursor-pointer"
                  >
                    −5%
                  </button>
                  <button
                    id="btnQuickRotate"
                    type="button"
                    title="تدوير 90°"
                    className="px-2 py-1 rounded-md hover:bg-[var(--secondary)] text-[var(--foreground)] cursor-pointer"
                  >
                    ↻ 90°
                  </button>
                  <button
                    id="btnQuickMirror"
                    type="button"
                    title="عكس القطعة"
                    className="px-2 py-1 rounded-md hover:bg-[var(--secondary)] text-[var(--foreground)] cursor-pointer"
                  >
                    ⇄
                  </button>
                  <button
                    id="btnQuickDelete"
                    type="button"
                    title="حذف القطعة"
                    aria-label="حذف القطعة"
                    className="px-2 py-1 rounded-md hover:bg-red-500/15 text-red-600 cursor-pointer"
                  >
                    🗑
                  </button>
                </div>
              </div>

              {/* Floating Top-End: Seam Check, Mobile CAD Toggle, Legend Info */}
              <div className="absolute top-3 end-3 z-20 flex items-center gap-1.5">
                {/* Mobile/Tablet CAD Toolbox Toggle */}
                <button
                  type="button"
                  onClick={() => setCadDockOpenMobile((v) => !v)}
                  className={`lg:hidden glass-panel border border-[var(--border)] h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    cadDockOpenMobile ? 'text-[var(--primary)] border-[var(--primary)]' : 'text-[var(--foreground)]'
                  }`}
                  title={ui.cadTools}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 19l7-7 3 3-7 7-3-3z" />
                    <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
                  </svg>
                  <span className="hidden sm:inline">{ui.cadTools}</span>
                </button>

                {/* Seam-Length & Ease Checker Popover Trigger */}
                <button
                  id="btnSeamCheckToggle"
                  type="button"
                  className="glass-panel border border-[var(--border)] h-8 px-2.5 rounded-lg text-xs font-medium text-[var(--foreground)] hover:bg-[var(--secondary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--muted-foreground)] shrink-0">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <span id="lblSeamCheckBtn" className="hidden sm:inline" />
                  <span id="seamCheckStatusDot" className="w-2 h-2 rounded-full bg-emerald-500 inline-block shrink-0" />
                </button>

                {/* Legend / Info Popover Trigger */}
                <div className="relative" ref={legendWrapRef}>
                  <button
                    type="button"
                    onClick={() => setLegendOpen((v) => !v)}
                    aria-label={ui.legendTitle}
                    title={ui.legendTitle}
                    className="glass-panel border border-[var(--border)] w-8 h-8 rounded-lg text-xs font-semibold text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    ?
                  </button>
                  <div
                    className={`${
                      legendOpen ? 'block' : 'hidden'
                    } absolute right-0 mt-2 w-64 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xl p-3 space-y-2.5 text-xs z-30`}
                    dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  >
                    <div className="font-semibold text-[var(--foreground)]">{ui.legendTitle}</div>
                    <div className="space-y-2 text-[var(--muted-foreground)]">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-0.5 bg-[var(--foreground)] inline-block shrink-0" />
                        <span id="legSew" />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-0 border-t-2 border-dashed border-[var(--primary)] inline-block shrink-0" />
                        <span id="legCut" />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-0 border-t border-dotted border-[var(--muted-foreground)] inline-block shrink-0" />
                        <span id="legA4" />
                      </div>
                    </div>
                    <div id="legLayersHint" className="pt-2 border-t border-[var(--border)] text-[11px] text-[var(--muted-foreground)] leading-relaxed" />
                  </div>
                </div>
              </div>

              {/* Floating Seam-Check Popover Panel (Hidden by default, opens on click) */}
              <div
                id="seamCheckPanel"
                dir={lang === 'ar' ? 'rtl' : 'ltr'}
                className="hidden absolute top-14 end-3 z-30 w-[min(360px,calc(100vw-24px))] max-h-[60dvh] overflow-y-auto custom-scroll glass-panel rounded-xl border border-[var(--border)] p-3 text-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border)]">
                  <span id="lblSeamCheckHeader" className="font-semibold text-[var(--foreground)]" />
                </div>
                <div id="seamCheckGrid" className="space-y-1.5" />
              </div>

              {/* Contextual Floating CAD Tool HUD (Only shown when actively drawing / measuring / using non-pan tools) */}
              <div
                id="cadActionBar"
                dir={lang === 'ar' ? 'rtl' : 'ltr'}
                className="hidden absolute top-14 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-24px)] glass-panel rounded-xl border border-[var(--border)] ps-3 pe-10 py-1.5 flex flex-wrap items-center justify-center gap-2 text-xs"
              >
                <button
                  id="btnCadActionBarClose"
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const bar = document.getElementById('cadActionBar');
                    if (bar) {
                      bar.classList.add('hidden');
                      bar.style.display = 'none';
                    }
                  }}
                  className="absolute top-1.5 left-1.5 inline-flex items-center justify-center w-7 h-7 rounded-lg bg-rose-500/15 text-rose-600 hover:bg-rose-500/25 border border-rose-500/30 cursor-pointer shrink-0 font-bold text-sm"
                  title="إغلاق"
                  aria-label="إغلاق"
                >
                  ✕
                </button>
                <span id="cadToolBadge" className="font-semibold text-[var(--primary)] whitespace-nowrap" />
                <span className="text-[var(--border)]" aria-hidden="true">|</span>
                <span id="cadToolHint" className="text-[var(--muted-foreground)] truncate max-w-[180px] sm:max-w-[340px]" />
                <span id="rulerReadout" className="hidden font-mono font-semibold text-[var(--primary)] px-1.5" />
                <div id="cadPolyControls" className="hidden inline-flex items-center gap-1.5">
                  <button
                    id="btnPolyFinish"
                    type="button"
                    className="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-medium hover:opacity-90 cursor-pointer"
                  />
                  <button
                    id="btnPolyCancel"
                    type="button"
                    className="px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--background)] cursor-pointer"
                  />
                </div>
                <div id="cadRectControls" className="hidden inline-flex items-center gap-1.5" dir="ltr">
                  <input
                    id="rectW"
                    type="number"
                    min="2"
                    max="150"
                    step="0.5"
                    defaultValue="20"
                    className="w-14 px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--background)] font-mono text-xs"
                    title="Width cm"
                  />
                  <span>×</span>
                  <input
                    id="rectH"
                    type="number"
                    min="2"
                    max="150"
                    step="0.5"
                    defaultValue="30"
                    className="w-14 px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--background)] font-mono text-xs"
                    title="Height cm"
                  />
                  <span>cm</span>
                  <button
                    id="btnRectCreate"
                    type="button"
                    className="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-medium hover:opacity-90 cursor-pointer"
                  />
                </div>
                <div id="cadCircleControls" className="hidden inline-flex flex-wrap items-center gap-1.5" dir="ltr">
                  <label className="inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                    <span id="lblCircleRadius">R</span>
                    <input
                      id="circleR"
                      type="number"
                      min="4"
                      max="120"
                      step="1"
                      defaultValue="28"
                      className="w-14 px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs"
                      title="Outer radius cm"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] text-[var(--muted-foreground)]">
                    <span id="lblCircleInner">r</span>
                    <input
                      id="circleInnerR"
                      type="number"
                      min="0"
                      max="80"
                      step="1"
                      defaultValue="10"
                      className="w-14 px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs"
                      title="Inner cutout radius cm (0 = full circle)"
                    />
                  </label>
                  <select
                    id="circleAngle"
                    defaultValue="180"
                    className="px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-xs cursor-pointer"
                    title="Arc angle"
                  >
                    <option value="360">360°</option>
                    <option value="180">180°</option>
                    <option value="90">90°</option>
                  </select>
                  <button
                    id="btnCircleCreate"
                    type="button"
                    className="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-medium hover:opacity-90 cursor-pointer"
                  />
                </div>
                <div id="cadButtonControls" className="hidden inline-flex items-center gap-1.5">
                  <span id="lblBtnCount" className="text-[11px] text-[var(--muted-foreground)]" />
                  <input
                    id="cadBtnCount"
                    type="number"
                    min="1"
                    max="20"
                    step="1"
                    defaultValue="5"
                    dir="ltr"
                    className="w-14 px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--background)] font-mono text-xs"
                  />
                </div>
                <div id="cadNoteControls" className="hidden inline-flex items-center gap-1.5">
                  <input
                    id="cadNoteText"
                    type="text"
                    maxLength={40}
                    className="w-44 sm:w-52 px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] text-xs"
                  />
                </div>
                <div id="cadSpreadControls" className="hidden inline-flex items-center gap-1.5" dir="ltr">
                  <span className="text-[11px] text-[var(--muted-foreground)]">cm</span>
                  <input
                    id="cadSpreadCm"
                    type="number"
                    min="1"
                    max="40"
                    step="1"
                    defaultValue="8"
                    className="w-14 px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--background)] font-mono text-xs"
                    title="Spread cm"
                  />
                </div>
                <div id="cadOffsetControls" className="hidden inline-flex items-center gap-1.5" dir="ltr">
                  <span className="text-[11px] text-[var(--muted-foreground)]">±cm</span>
                  <input
                    id="cadOffsetCm"
                    type="number"
                    min="-20"
                    max="20"
                    step="0.5"
                    defaultValue="2"
                    className="w-14 px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--background)] font-mono text-xs"
                    title="Edge offset cm"
                  />
                </div>
                <div id="cadPleatControls" className="hidden inline-flex items-center gap-1.5" dir="ltr">
                  <span className="text-[11px] text-[var(--muted-foreground)]">cm</span>
                  <input
                    id="cadPleatCm"
                    type="number"
                    min="1"
                    max="15"
                    step="0.5"
                    defaultValue="4"
                    className="w-14 px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--background)] font-mono text-xs"
                    title="Pleat depth cm"
                  />
                </div>
              </div>

              {/* Floating CAD Dock (2-column compact grid on Desktop, horizontal scrollable strip on Mobile/Tablet) */}
              <div
                id="cadToolbox"
                className={`${
                  cadDockOpenMobile ? 'flex' : 'hidden lg:grid'
                } absolute z-30 bottom-[52px] left-2 right-2 lg:top-auto lg:bottom-3 lg:right-auto lg:left-3 lg:translate-y-0 lg:max-h-[calc(100%-64px)] lg:overflow-y-auto glass-panel border border-[var(--border)] rounded-xl p-1.5 lg:p-1 flex-row items-center lg:grid-cols-2 lg:place-items-center gap-0.5 overflow-x-auto no-scrollbar`}
                role="toolbar"
                aria-label="CAD Toolbox"
              >
                {/* Group 1: Select, Move, Shape & Cut */}
                <button data-tool="pan" type="button" className="cad-tool-btn" title="تحديد وتحريك اللوحة (Pan / Select)" aria-label="تحديد وتحريك اللوحة">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M18 11V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v0" />
                    <path d="M14 10V4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v2" />
                    <path d="M10 10.5V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v8" />
                    <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
                  </svg>
                </button>
                <button data-tool="move" type="button" className="cad-tool-btn" title="نقل القطعة (Move Piece)" aria-label="نقل القطعة">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <polyline points="5 9 2 12 5 15" />
                    <polyline points="9 5 12 2 15 5" />
                    <polyline points="15 19 12 22 9 19" />
                    <polyline points="19 9 22 12 19 15" />
                    <line x1="2" y1="12" x2="22" y2="12" />
                    <line x1="12" y1="2" x2="12" y2="22" />
                  </svg>
                </button>
                <button data-tool="node" type="button" className="cad-tool-btn" title="تعديل النقاط والمنحنيات (Edit Points)" aria-label="تعديل النقاط والمنحنيات">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M4 20 L12 6 L20 18" />
                    <rect x="2" y="18" width="4" height="4" fill="currentColor" />
                    <rect x="10" y="4" width="4" height="4" fill="currentColor" />
                    <rect x="18" y="16" width="4" height="4" fill="currentColor" />
                  </svg>
                </button>
                <button data-tool="addnode" type="button" className="cad-tool-btn" title="إضافة / حذف نقطة (Add / Remove Point)" aria-label="إضافة أو حذف نقطة">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <circle cx="12" cy="12" r="9" />
                    <line x1="12" y1="8" x2="12" y2="16" />
                    <line x1="8" y1="12" x2="16" y2="12" />
                  </svg>
                </button>
                <button data-tool="curve" type="button" className="cad-tool-btn" title="تقويس الحافة (Bend Edge Curve)" aria-label="تقويس الحافة">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M4 19 C 6 6, 18 6, 20 19" />
                    <circle cx="4" cy="19" r="2" fill="currentColor" />
                    <circle cx="20" cy="19" r="2" fill="currentColor" />
                    <circle cx="12" cy="9" r="2.2" />
                  </svg>
                </button>
                <button data-tool="split" type="button" className="cad-tool-btn" title="قص وتقسيم القطعة (Split / Slash)" aria-label="قص وتقسيم القطعة">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <circle cx="6" cy="6" r="3" />
                    <circle cx="6" cy="18" r="3" />
                    <line x1="20" y1="4" x2="8.12" y2="15.88" />
                    <line x1="14.47" y1="14.48" x2="20" y2="20" />
                    <line x1="8.12" y1="8.12" x2="12" y2="12" />
                  </svg>
                </button>

                <div className="w-px h-5 lg:col-span-2 lg:w-full lg:h-px bg-[var(--border)] mx-0.5 lg:mx-0 lg:my-0.5 shrink-0" />

                {/* Group 2: Draft Shapes & Fold */}
                <button data-tool="poly" type="button" className="cad-tool-btn" title="رسم قطعة باترون حرة (Draw Pattern Piece)" aria-label="رسم قطعة باترون حرة">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M12 19l7-7 3 3-7 7-3-3z" />
                    <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
                    <circle cx="11" cy="11" r="2" />
                  </svg>
                </button>
                <button data-tool="rect" type="button" className="cad-tool-btn" title="رسم مستطيل (Draw Rectangle)" aria-label="رسم مستطيل">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <rect x="3" y="5" width="18" height="14" rx="1" />
                  </svg>
                </button>
                <button data-tool="circle" type="button" className="cad-tool-btn" title="رسم دائرة / كلوش (Circle / Flounce)" aria-label="رسم دائرة أو كلوش">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <circle cx="12" cy="12" r="9" />
                    <circle cx="12" cy="12" r="3.2" strokeDasharray="2 1.5" />
                  </svg>
                </button>
                <button data-tool="fold" type="button" className="cad-tool-btn" title="تعيين خط الطي (Set Fold Edge)" aria-label="تعيين خط الطي">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <line x1="7" y1="3" x2="7" y2="21" />
                    <polyline points="17 5 7 5 7 19 17 19" strokeDasharray="2.5 2" />
                    <polyline points="13 9 17 12 13 15" />
                  </svg>
                </button>

                <div className="w-px h-5 lg:col-span-2 lg:w-full lg:h-px bg-[var(--border)] mx-0.5 lg:mx-0 lg:my-0.5 shrink-0" />

                {/* Group 3: Pattern Markings & Measure */}
                <button data-tool="notch" type="button" className="cad-tool-btn" title="إضافة فورد / علامة تجميع (Add Notch)" aria-label="إضافة علامة تجميع">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <line x1="3" y1="18" x2="21" y2="18" />
                    <polyline points="9 18 12 10 15 18" />
                  </svg>
                </button>
                <button data-tool="dart" type="button" className="cad-tool-btn" title="رسم بنسة (Draw Dart)" aria-label="رسم بنسة">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <polyline points="5 4 12 20 19 4" />
                    <line x1="3" y1="4" x2="21" y2="4" strokeDasharray="2 2" />
                  </svg>
                </button>
                <button data-tool="grain" type="button" className="cad-tool-btn" title="رسم خط النسيج (Draw Grainline)" aria-label="رسم خط النسيج">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <line x1="12" y1="3" x2="12" y2="21" />
                    <polyline points="8 7 12 3 16 7" />
                    <polyline points="8 17 12 21 16 17" />
                  </svg>
                </button>
                <button data-tool="buttons" type="button" className="cad-tool-btn" title="عراوي وأزرار (Buttonholes)" aria-label="عراوي وأزرار">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <line x1="6" y1="6" x2="18" y2="6" />
                    <line x1="6" y1="4" x2="6" y2="8" />
                    <line x1="18" y1="4" x2="18" y2="8" />
                    <line x1="6" y1="12" x2="18" y2="12" />
                    <line x1="6" y1="10" x2="6" y2="14" />
                    <line x1="18" y1="10" x2="18" y2="14" />
                    <line x1="6" y1="18" x2="18" y2="18" />
                    <line x1="6" y1="16" x2="6" y2="20" />
                    <line x1="18" y1="16" x2="18" y2="20" />
                  </svg>
                </button>
                <button data-tool="note" type="button" className="cad-tool-btn" title="إضافة ملاحظة نصية (Text Annotation)" aria-label="إضافة ملاحظة نصية">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <polyline points="4 7 4 4 20 4 20 7" />
                    <line x1="9" y1="20" x2="15" y2="20" />
                    <line x1="12" y1="4" x2="12" y2="20" />
                  </svg>
                </button>
                <button data-tool="ruler" id="btnRulerTool" type="button" className="cad-tool-btn" title="مسطرة القياس (Measure Ruler)" aria-label="مسطرة القياس">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z" />
                    <path d="m14.5 12.5 2-2" />
                    <path d="m11.5 9.5 2-2" />
                    <path d="m8.5 6.5 2-2" />
                  </svg>
                </button>
                <span id="lblRulerTool" className="hidden" aria-hidden="true" />

                <div className="w-px h-5 lg:col-span-2 lg:w-full lg:h-px bg-[var(--border)] mx-0.5 lg:mx-0 lg:my-0.5 shrink-0" />

                {/* Group 4: Pro Tailoring Tools (Slash & Spread, Edge Offset, Pleat, Join, Smooth) */}
                <button data-tool="spread" type="button" className="cad-tool-btn" title="توسيع وتفريغ (Slash & Spread)" aria-label="توسيع وتفريغ">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M12 4L4 20h6l2-6 2 6h6L12 4z" />
                    <path d="M8 17h8" strokeDasharray="2 2" />
                  </svg>
                </button>
                <button data-tool="offset" type="button" className="cad-tool-btn" title="توسيع / تضييق حافة (Offset)" aria-label="توسيع أو تضييق حافة">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <line x1="6" y1="4" x2="6" y2="20" />
                    <line x1="18" y1="4" x2="18" y2="20" strokeDasharray="3 2" />
                    <path d="M9 12h6m-2-3 3 3-3 3" />
                  </svg>
                </button>
                <button data-tool="pleat" type="button" className="cad-tool-btn" title="إضافة كسرة (Pleat)" aria-label="إضافة كسرة">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M3 5h5l2 14 2-14 2 14 2-14h5" />
                  </svg>
                </button>
                <button data-tool="join" type="button" className="cad-tool-btn" title="دمج قطعتين (Join)" aria-label="دمج قطعتين">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <rect x="3" y="5" width="7" height="14" rx="1" />
                    <rect x="14" y="5" width="7" height="14" rx="1" />
                    <path d="M10 12h4" />
                  </svg>
                </button>
                <button data-tool="smooth" type="button" className="cad-tool-btn" title="تنعيم المنحنى (Smooth)" aria-label="تنعيم المنحنى">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                    <path d="M3 17C7 5 17 5 21 17" />
                    <circle cx="12" cy="8" r="2" fill="currentColor" />
                  </svg>
                </button>

                <div className="w-px h-5 lg:col-span-2 lg:w-full lg:h-px bg-[var(--border)] mx-0.5 lg:mx-0 lg:my-0.5 shrink-0" />

                <button
                  id="btnUndo"
                  type="button"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35 transition-colors shrink-0 cursor-pointer"
                  title="تراجع (Ctrl+Z)"
                  aria-label="تراجع"
                >
                  ↶
                </button>
                <button
                  id="btnRedo"
                  type="button"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)] disabled:opacity-35 transition-colors shrink-0 cursor-pointer"
                  title="إعادة (Ctrl+Y)"
                  aria-label="إعادة"
                >
                  ↷
                </button>

                {/* CAD Grid / Snap / Blank Canvas Options Trigger */}
                <div className="relative shrink-0 lg:col-span-2 lg:w-full" ref={cadOptsWrapRef}>
                  <button
                    type="button"
                    onClick={() => setCadOptsOpen((v) => !v)}
                    aria-expanded={cadOptsOpen}
                    title={ui.cadOptions}
                    aria-label={ui.cadOptions}
                    className={`w-8 lg:w-full h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      cadOptsOpen
                        ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-sm'
                        : 'text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                      <circle cx="12" cy="12" r="3" />
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Unclipped CAD Grid / Snap / Blank Canvas Popover */}
              <div
                id="cadOptsPopover"
                ref={cadOptsPopoverRef}
                dir={lang === 'ar' ? 'rtl' : 'ltr'}
                className={`${
                  cadOptsOpen ? 'block' : 'hidden'
                } absolute bottom-[104px] left-2 lg:bottom-14 lg:left-[88px] z-40 w-60 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xl p-3 space-y-2 text-xs`}
              >
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border)]">
                  <span className="font-semibold text-[var(--foreground)]">{ui.cadOptions}</span>
                  <button
                    type="button"
                    onClick={() => setCadOptsOpen(false)}
                    className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
                    aria-label={ui.close}
                  >
                    ✕
                  </button>
                </div>
                <label className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[var(--secondary)] cursor-pointer select-none">
                  <span id="lblDraftGrid" className="text-[var(--foreground)]" />
                  <input id="optDraftGrid" type="checkbox" defaultChecked className="accent-[var(--primary)]" />
                </label>
                <label className="flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[var(--secondary)] cursor-pointer select-none">
                  <span id="lblSnapGrid" className="text-[var(--foreground)]" />
                  <input id="optSnapGrid" type="checkbox" defaultChecked className="accent-[var(--primary)]" />
                </label>
                <div className="border-t border-[var(--border)] pt-2 space-y-1.5">
                  <button
                    id="btnBlankCanvas"
                    type="button"
                    className="w-full py-2 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-start font-medium transition-colors cursor-pointer"
                  />
                  <button
                    id="btnResetManual"
                    type="button"
                    className="hidden w-full py-2 px-2.5 rounded-lg border border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 text-start font-medium transition-colors cursor-pointer"
                  />
                </div>
              </div>

              {/* Floating Bottom-End: Sleek Zoom Controls */}
              <div
                className="absolute bottom-3 end-3 z-20 glass-panel border border-[var(--border)] rounded-lg p-0.5 flex items-center gap-0.5 text-xs"
                dir="ltr"
              >
                <button
                  id="btnZoomOut"
                  type="button"
                  className="w-7 h-7 rounded-md hover:bg-[var(--secondary)] text-[var(--foreground)] flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Zoom out"
                >
                  −
                </button>
                <span id="zoomLabel" className="font-mono tabular-nums w-11 text-center text-[11px] text-[var(--muted-foreground)]">
                  100%
                </span>
                <button
                  id="btnZoomIn"
                  type="button"
                  className="w-7 h-7 rounded-md hover:bg-[var(--secondary)] text-[var(--foreground)] flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Zoom in"
                >
                  +
                </button>
                <div className="w-px h-4 bg-[var(--border)] mx-0.5" />
                <button
                  id="btnZoomFit"
                  type="button"
                  className="h-7 px-2 rounded-md hover:bg-[var(--secondary)] text-[var(--foreground)] font-medium transition-colors cursor-pointer whitespace-nowrap"
                />
                <div className="w-px h-4 bg-[var(--border)] mx-0.5" />
                <button
                  id="btnToggleA4Grid"
                  type="button"
                  dir="rtl"
                  aria-pressed="true"
                  title="إظهار / إخفاء شبكة صفحات A4"
                  aria-label="إظهار أو إخفاء شبكة A4"
                  className="h-7 px-2 rounded-md bg-[var(--primary)] text-[var(--primary-foreground)] font-medium transition-colors cursor-pointer whitespace-nowrap text-[11px]"
                >
                  شبكة <span dir="ltr" style={{ unicodeBidi: 'isolate' }}>A4</span>
                </button>
              </div>

              {/* Floating Piece Inspector (Appears cleanly only when a pattern piece is selected) */}
              <div
                id="pieceInspector"
                className="hidden absolute bottom-[104px] lg:bottom-3 left-2 lg:left-[88px] right-2 sm:right-auto sm:w-80 z-30 glass-panel border border-[var(--border)] rounded-xl p-3.5 text-xs space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    id="inspNameInput"
                    type="text"
                    className="font-semibold text-sm bg-transparent border-b border-transparent focus:border-[var(--primary)] outline-none flex-1 min-w-0 text-[var(--foreground)]"
                  />
                  <button
                    id="inspClose"
                    type="button"
                    onClick={() => {
                      const box = document.getElementById('pieceInspector');
                      if (box) {
                        box.classList.add('hidden');
                        box.style.display = 'none';
                      }
                    }}
                    className="w-7 h-7 rounded-lg flex items-center justify-center bg-rose-500/15 text-rose-600 hover:bg-rose-500/25 border border-rose-500/30 cursor-pointer font-bold"
                    aria-label={ui.close}
                  >
                    ✕
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span id="inspCut" className="text-[var(--primary)] font-medium" />
                  <span id="inspDims" className="text-[var(--muted-foreground)] font-mono" />
                </div>
                <p id="inspNote" className="text-[var(--muted-foreground)] leading-relaxed" />
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[var(--border)]">
                  <button
                    id="btnPieceUnfold"
                    type="button"
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-medium cursor-pointer"
                  />
                  <button
                    id="btnPieceRot90"
                    type="button"
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-medium cursor-pointer"
                  />
                  <button
                    id="btnPieceMirror"
                    type="button"
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-medium cursor-pointer"
                  />
                  <button
                    id="btnPieceDup"
                    type="button"
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] font-medium cursor-pointer"
                  />
                  <button
                    id="btnPieceDel"
                    type="button"
                    className="px-2.5 py-1.5 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 font-medium cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* VIEW 2: FABRIC NESTING / CUTTING LAYOUT */}
          <div id="view-nesting" className="stage-view hidden flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2.5 border-b border-[var(--border)] bg-[var(--card)] text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <span id="lblRollWidth" className="text-[var(--muted-foreground)] font-medium" />
                <div id="fabricWidthBtns" className="inline-flex rounded-lg bg-[var(--surface-subtle)] p-0.5" dir="ltr">
                  <button data-fw="110" type="button" className="fw-btn px-2.5 py-1 rounded-md text-xs font-mono cursor-pointer">
                    110 cm
                  </button>
                  <button data-fw="140" type="button" className="fw-btn px-2.5 py-1 rounded-md text-xs font-mono cursor-pointer">
                    140 cm
                  </button>
                  <button data-fw="150" type="button" className="fw-btn px-2.5 py-1 rounded-md text-xs font-mono cursor-pointer">
                    150 cm
                  </button>
                </div>
                <div id="fabricFoldBtns" className="inline-flex rounded-lg bg-[var(--surface-subtle)] p-0.5">
                  <button data-fold="folded" type="button" className="ff-btn px-2.5 py-1 rounded-md text-xs cursor-pointer" />
                  <button data-fold="open" type="button" className="ff-btn px-2.5 py-1 rounded-md text-xs cursor-pointer" />
                </div>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[var(--muted-foreground)]">
                  <input id="optNap" type="checkbox" className="accent-[var(--primary)]" />
                  <span id="lblOptNap" />
                </label>
              </div>
              <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                <span id="nestLengthBadge" className="font-semibold text-[var(--primary)]" />
                <span className="text-[var(--border)]" aria-hidden="true">·</span>
                <span id="nestEffBadge" className="text-[var(--muted-foreground)]" />
              </div>
            </div>
            <div className="flex-1 overflow-auto custom-scroll p-4 sm:p-6 space-y-5">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 overflow-x-auto" dir="ltr">
                <svg id="nestingSvg" className="w-full min-w-[540px] block" xmlns="http://www.w3.org/2000/svg" />
              </div>
              <div id="nestingLegend" className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs" />
            </div>
          </div>

          {/* VIEW 3: DYNAMIC SEWING GUIDE & BILL OF MATERIALS */}
          <div id="view-guide" className="stage-view hidden flex-1 overflow-y-auto custom-scroll p-4 sm:p-6">
            <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3 h-fit">
                <h3 id="lblBomTitle" className="font-semibold text-sm pb-2.5 border-b border-[var(--border)]" />
                <ul id="bomList" className="divide-y divide-[var(--border)] text-xs" />
              </div>
              <div className="lg:col-span-7 rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
                <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border)] gap-2">
                  <h3 id="lblStepsTitle" className="font-semibold text-sm" />
                  <div className="flex items-center gap-2">
                    <span id="stepsProgressLabel" className="font-mono text-xs text-[var(--primary)] font-semibold" />
                    <button
                      id="btnPrintGuide"
                      type="button"
                      className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[11px] font-medium text-[var(--foreground)] cursor-pointer whitespace-nowrap"
                    >
                      🖨️ طباعة الدليل
                    </button>
                  </div>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[var(--secondary)] overflow-hidden">
                  <div id="stepsProgressBar" className="h-full bg-[var(--primary)] transition-all duration-300 w-0" />
                </div>
                <ol id="sewingStepsList" className="space-y-2 text-xs" />
              </div>
            </div>
          </div>

          {/* VIEW 5: MEASUREMENT ASSISTANT, PROFILES & SMART ESTIMATOR */}
          <div id="view-measure" className="stage-view hidden flex-1 overflow-y-auto custom-scroll p-4 sm:p-6">
            <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
                <h3 id="lblGuideDiagramTitle" className="font-semibold text-sm" />
                <div id="measurePills" className="flex flex-wrap gap-1.5" />
                <div className="flex flex-col sm:flex-row items-center gap-5 pt-2">
                  <svg id="bodyDiagramSvg" viewBox="0 0 220 340" className="w-44 h-68 shrink-0" xmlns="http://www.w3.org/2000/svg" />
                  <div className="flex-1 space-y-2 text-xs">
                    <div id="activeGuideName" className="text-sm font-semibold text-[var(--primary)]" />
                    <p id="activeGuideText" className="text-[var(--muted-foreground)] leading-relaxed" />
                    <div id="activeGuideVal" className="font-mono text-base font-semibold pt-1" />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 space-y-6">
                <div className="rounded-xl border border-[var(--primary)]/30 bg-[var(--primary)]/5 p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-sm text-[var(--primary)]">قياس تلقائي من الصورة (بالذكاء الاصطناعي)</h3>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--primary)]/15 text-[var(--primary)] text-[10px] font-medium">A4 / الطول</span>
                  </div>
                  <p className="text-[var(--muted-foreground)] leading-relaxed">
                    ارفع صورة كاملة للشخص مع إدخال الطول (سم)، أو صورة مسطحة للقطعة وبجانبها ورقة A4 لاستخراج المقاسات تلقائياً بدون شريط قياس.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      id="photoMeasureMode"
                      defaultValue="body"
                      className="h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs cursor-pointer"
                    >
                      <option value="body">صورة كاملة + الطول (سم)</option>
                      <option value="flatlay">صورة مسطحة + ورقة A4</option>
                    </select>
                    <input
                      id="photoMeasureHeight"
                      type="number"
                      min="80"
                      max="220"
                      defaultValue="168"
                      dir="ltr"
                      placeholder="الطول (سم)"
                      className="h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono text-xs"
                    />
                  </div>
                  <label className="flex items-center justify-center gap-2 w-full h-9 px-3 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-medium hover:opacity-90 cursor-pointer">
                    <span>📷 رفع صورة واستخراج المقاسات تلقائياً</span>
                    <input id="photoMeasureFile" type="file" accept="image/*" className="hidden" />
                  </label>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <p className="text-[11px] text-[var(--muted-foreground)]">
                      القياسات من الصورة تقديرية — يُنصح بمراجعتها بشريط القياس.
                    </p>
                    <label className="text-[11px] font-medium text-[var(--primary)] hover:underline cursor-pointer shrink-0 whitespace-nowrap">
                      <span id="lblPhotoUpload" />
                      <input id="photoMeasInput" type="file" accept="image/*" className="hidden" />
                    </label>
                  </div>
                  <div id="photoMeasureStatus" className="hidden text-[11px] text-[var(--muted-foreground)] leading-relaxed" />
                  <div id="photoPreviewWrap" className="hidden pt-3 border-t border-[var(--border)] space-y-2">
                    <div className="flex items-center gap-3">
                      <img id="photoPreviewImg" alt="Silhouette" className="w-20 h-28 object-cover rounded-lg border border-[var(--border)]" />
                      <div className="flex-1 space-y-1.5">
                        <div id="photoStatusText" className="text-[var(--foreground)] font-medium" />
                        <p id="photoCalibNote" className="text-[var(--muted-foreground)]" />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3.5 text-xs">
                  <h3 id="lblEstimatorTitle" className="font-semibold text-sm" />
                  <p id="lblEstimatorDesc" className="text-[var(--muted-foreground)] leading-relaxed" />
                  <div className="grid grid-cols-3 gap-2.5">
                    <label className="space-y-1">
                      <span id="lblEstHeight" className="block text-[var(--muted-foreground)]" />
                      <input
                        id="estHeight"
                        type="number"
                        min="140"
                        max="210"
                        defaultValue="168"
                        className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono"
                        dir="ltr"
                      />
                    </label>
                    <label className="space-y-1">
                      <span id="lblEstWeight" className="block text-[var(--muted-foreground)]" />
                      <input
                        id="estWeight"
                        type="number"
                        min="40"
                        max="150"
                        defaultValue="64"
                        className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono"
                        dir="ltr"
                      />
                    </label>
                    <label className="space-y-1">
                      <span id="lblEstBuild" className="block text-[var(--muted-foreground)]" />
                      <select
                        id="estBuild"
                        className="w-full h-9 px-2 rounded-lg border border-[var(--border)] bg-[var(--background)]"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      id="btnRunEstimate"
                      type="button"
                      className="h-9 px-4 rounded-lg font-medium bg-[var(--primary)] text-[var(--primary-foreground)] hover:opacity-92 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3.5 text-xs">
                  <h3 id="lblProfilesTitle" className="font-semibold text-sm" />
                  <div className="flex gap-2">
                    <input
                      id="newProfileName"
                      type="text"
                      className="flex-1 h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)]"
                    />
                    <button
                      id="btnSaveProfile"
                      type="button"
                      className="h-9 px-4 rounded-lg font-medium bg-[var(--primary)] text-[var(--primary-foreground)] hover:opacity-92 shrink-0 cursor-pointer"
                    />
                  </div>
                  <div id="profilesList" className="space-y-2 max-h-52 overflow-y-auto custom-scroll" />
                </div>
              </div>
            </div>
          </div>

          {/* VIEW 6: PRICING CALCULATOR & ATELIER BRANDING */}
          <div id="view-business" className="stage-view hidden flex-1 overflow-y-auto custom-scroll p-4 sm:p-6">
            <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
              <div className="lg:col-span-7 rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-3 gap-2">
                  <h3 id="lblCalcTitle" className="font-semibold text-sm" />
                  <select
                    id="calcCurrency"
                    defaultValue="EUR"
                    className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono text-xs"
                    dir="ltr"
                  >
                    <option value="EUR">EUR (€)</option>
                    <option value="USD">USD ($)</option>
                    <option value="SAR">SAR (ر.س)</option>
                    <option value="AED">AED (د.إ)</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span id="lblCalcFabricPrice" className="block text-[var(--muted-foreground)]" />
                    <input
                      id="calcFabricPrice"
                      type="text"
                      inputMode="decimal"
                      defaultValue="14"
                      className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono"
                      dir="ltr"
                    />
                  </label>
                  <label className="space-y-1">
                    <span id="lblCalcNotions" className="block text-[var(--muted-foreground)]" />
                    <input
                      id="calcNotions"
                      type="text"
                      inputMode="decimal"
                      defaultValue="6"
                      className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono"
                      dir="ltr"
                    />
                  </label>
                  <label className="space-y-1">
                    <span id="lblCalcHours" className="block text-[var(--muted-foreground)]" />
                    <input
                      id="calcHours"
                      type="text"
                      inputMode="decimal"
                      defaultValue="3.5"
                      className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono"
                      dir="ltr"
                    />
                  </label>
                  <label className="space-y-1">
                    <span id="lblCalcHourly" className="block text-[var(--muted-foreground)]" />
                    <input
                      id="calcHourly"
                      type="number"
                      min="0"
                      step="1"
                      defaultValue="25"
                      className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono"
                      dir="ltr"
                    />
                  </label>
                  <label className="space-y-1">
                    <span id="lblCalcOverhead" className="block text-[var(--muted-foreground)]" />
                    <input
                      id="calcOverhead"
                      type="number"
                      min="0"
                      max="100"
                      step="5"
                      defaultValue="15"
                      className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono"
                      dir="ltr"
                    />
                  </label>
                  <label className="space-y-1">
                    <span id="lblCalcMargin" className="block text-[var(--muted-foreground)]" />
                    <input
                      id="calcMargin"
                      type="number"
                      min="0"
                      max="200"
                      step="5"
                      defaultValue="35"
                      className="w-full h-9 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-mono"
                      dir="ltr"
                    />
                  </label>
                </div>
                <div id="calcBreakdown" className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[var(--border)]" />
              </div>

              <div className="lg:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 space-y-3.5 h-fit">
                <h3 id="lblBrandTitle" className="font-semibold text-sm border-b border-[var(--border)] pb-3" />
                <label className="space-y-1 block">
                  <span id="lblBrandName" className="block text-[var(--muted-foreground)]" />
                  <input
                    id="brandNameInput"
                    type="text"
                    className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)]"
                  />
                </label>
                <label className="space-y-1 block">
                  <span id="lblBrandTag" className="block text-[var(--muted-foreground)]" />
                  <input
                    id="brandTagInput"
                    type="text"
                    className="w-full h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)]"
                  />
                </label>
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="h-9 px-4 rounded-lg font-medium bg-[var(--primary)] text-[var(--primary-foreground)] cursor-pointer hover:opacity-92 inline-flex items-center">
                      <span id="lblBrandLogoUpload" />
                      <input id="brandLogoInput" type="file" accept="image/*" className="hidden" />
                    </label>
                    <button
                      id="btnBrandLogoClear"
                      type="button"
                      className="h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] cursor-pointer"
                    />
                  </div>
                  <div
                    id="brandLogoPreviewBox"
                    className="hidden p-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] flex items-center gap-3"
                  >
                    <img id="brandLogoPreview" alt="Atelier Logo" className="h-12 max-w-[120px] object-contain" />
                    <span id="lblBrandLogoActive" className="text-[var(--muted-foreground)]" />
                  </div>
                  <p id="lblBrandHint" className="text-[var(--muted-foreground)] leading-relaxed" />
                </div>
              </div>
            </div>
          </div>

          {/* Global Toast */}
          <div
            id="toast"
            className="hidden fixed bottom-18 lg:bottom-5 left-1/2 -translate-x-1/2 z-[60] bg-[var(--foreground)] text-[var(--card)] px-4 py-2 rounded-lg shadow-xl text-xs font-medium max-w-[90vw] text-center"
          />
        </section>
      </main>

      {/* Mobile & Tablet Thumb-Zone Bottom Navigation Bar (< lg) */}
      <nav
        className="lg:hidden shrink-0 border-t border-[var(--border)] bg-[var(--card)]/95 backdrop-blur-md pb-safe z-20"
        aria-label="Mobile Workspace Navigation"
      >
        <div className="grid grid-cols-5 h-14">
          <button type="button" data-view="pattern" data-mobile-tab="true" className="stage-tab flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M9 3v18M3 9h18" />
            </svg>
            <span className="truncate max-w-full px-0.5">{ui.tabsShort.pattern}</span>
          </button>
          <button type="button" data-view="nesting" data-mobile-tab="true" className="stage-tab flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="2" y="5" width="20" height="14" rx="2" />
              <line x1="2" y1="10" x2="22" y2="10" strokeDasharray="3 2" />
            </svg>
            <span className="truncate max-w-full px-0.5">{ui.tabsShort.nesting}</span>
          </button>
          <button type="button" data-view="guide" data-mobile-tab="true" className="stage-tab flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M9 11l3 3L22 4" />
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
            </svg>
            <span className="truncate max-w-full px-0.5">{ui.tabsShort.guide}</span>
          </button>
          <button type="button" data-view="measure" data-mobile-tab="true" className="stage-tab flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z" />
              <path d="m14.5 12.5 2-2M11.5 9.5l2-2M8.5 6.5l2-2" />
            </svg>
            <span className="truncate max-w-full px-0.5">{ui.tabsShort.measure}</span>
          </button>
          <button type="button" data-view="business" data-mobile-tab="true" className="stage-tab flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="4" y="2" width="16" height="20" rx="2" />
              <line x1="8" y1="6" x2="16" y2="6" />
              <line x1="8" y1="12" x2="16" y2="12" />
              <line x1="8" y1="16" x2="12" y2="16" />
            </svg>
            <span className="truncate max-w-full px-0.5">{ui.tabsShort.business}</span>
          </button>
        </div>
      </nav>

      {/* Projects Save/Load Modal */}
      <div id="projectsModal" className="hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] p-5 shadow-2xl space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h3 id="lblModalProjects" className="font-semibold text-sm" />
            <button
              id="btnCloseProjects"
              type="button"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="flex gap-2">
            <input
              id="newProjectName"
              type="text"
              className="flex-1 h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)]"
            />
            <button
              id="btnSaveProject"
              type="button"
              className="h-9 px-4 rounded-lg font-medium bg-[var(--primary)] text-[var(--primary-foreground)] shrink-0 cursor-pointer"
            />
          </div>
          <div id="projectsList" className="space-y-2 max-h-60 overflow-y-auto custom-scroll" />
          <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--border)]">
            <button
              id="btnExportJson"
              type="button"
              className="h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--secondary)] text-[var(--secondary-foreground)] cursor-pointer"
            />
            <label className="h-9 px-3 rounded-lg border border-[var(--border)] bg-[var(--background)] cursor-pointer hover:bg-[var(--secondary)] inline-flex items-center">
              <span id="lblImportJson" />
              <input id="importJsonInput" type="file" accept=".json,application/json" className="hidden" />
            </label>
          </div>
        </div>
      </div>

      {/* Export Preview, Download, Print & Copy Modal */}
      <div id="exportModal" className="hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="w-full sm:max-w-4xl max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xl overflow-hidden text-xs">
          <div className="shrink-0 px-5 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 id="exportModalTitle" className="font-semibold text-sm text-[var(--foreground)] truncate" />
              <div id="exportModalMeta" className="text-[var(--muted-foreground)] font-mono truncate" dir="ltr" />
            </div>
            <button
              id="btnCloseExport"
              type="button"
              className="w-8 h-8 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] flex items-center justify-center cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>

          <div
            id="exportSandboxNotice"
            className="hidden shrink-0 px-5 py-2 border-b border-amber-500/30 bg-amber-500/10 text-[var(--foreground)] text-[11px] leading-relaxed"
          />

          <div className="shrink-0 px-5 py-3 border-b border-[var(--border)] bg-[var(--surface-subtle)]/60 flex flex-wrap items-center gap-2">
            <a
              id="exportDirectLink"
              href="#"
              download=""
              className="h-9 px-3.5 rounded-lg font-medium bg-[var(--primary)] text-[var(--primary-foreground)] hover:opacity-92 inline-flex items-center gap-1.5 no-underline cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span id="lblExpDownload" />
            </a>
            <button
              id="btnExpPrint"
              type="button"
              className="h-9 px-3.5 rounded-lg font-medium border border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)] hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="6 9 6 2 18 2 18 9" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="8" />
              </svg>
              <span id="lblExpPrint" />
            </button>
            <a
              id="btnExpOpenTab"
              href="#"
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 px-3.5 rounded-lg font-medium border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--secondary)] inline-flex items-center gap-1.5 no-underline cursor-pointer"
            />
            <button
              id="btnExpCopy"
              type="button"
              className="h-9 px-3.5 rounded-lg font-medium border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span id="lblExpCopy" />
            </button>
          </div>

          <div
            id="exportPdfTabs"
            className="hidden shrink-0 px-5 pt-2.5 flex items-center gap-2 border-b border-[var(--border)] bg-[var(--card)]"
          >
            <button
              id="btnExpTabOverview"
              type="button"
              className="px-3 py-1.5 rounded-t-lg font-semibold border border-b-0 border-[var(--border)] bg-[var(--primary)] text-[var(--primary-foreground)] cursor-pointer"
            />
            <button
              id="btnExpTabPdfViewer"
              type="button"
              className="px-3 py-1.5 rounded-t-lg font-medium border border-b-0 border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
            />
          </div>

          <div className="flex-1 overflow-y-auto custom-scroll p-5 space-y-3 bg-[var(--card)]">
            <div id="exportOverviewPane" className="space-y-3">
              <div id="exportPageStripWrap" className="hidden space-y-1.5">
                <div id="exportPageStripLabel" className="text-[var(--muted-foreground)] font-medium" />
                <div id="exportPageStrip" className="flex flex-wrap gap-1.5" dir="ltr" />
              </div>
              <div
                id="exportVisualPreview"
                className="rounded-xl border border-[var(--border)] bg-white p-3 overflow-auto max-h-[380px]"
                dir="ltr"
              />
            </div>

            <div id="exportPdfViewerPane" className="hidden space-y-2">
              <div id="exportPngHint" className="hidden text-[11px] text-[var(--muted-foreground)]" />
              <div
                id="exportPdfFrameHost"
                className="w-full min-h-[340px] max-h-[440px] rounded-xl border border-[var(--border)] overflow-auto bg-zinc-900"
              />
            </div>

            <div id="exportCodeWrap" className="hidden space-y-1.5">
              <div id="exportCodeLabel" className="text-[var(--muted-foreground)] font-medium" />
              <textarea
                id="exportCodeArea"
                readOnly
                rows={8}
                dir="ltr"
                className="w-full p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] font-mono text-[11px] resize-y"
              />
            </div>
            <p id="exportSandboxTip" className="text-[var(--muted-foreground)] leading-relaxed" />
          </div>
        </div>
      </div>

      {/* In-App Fullscreen Sheet Preview Overlay */}
      <div id="exportFullscreenOverlay" className="hidden fixed inset-0 z-[55] bg-zinc-950/95 flex flex-col">
        <div className="shrink-0 px-4 py-3 bg-zinc-900 border-b border-zinc-800 text-white flex items-center justify-between gap-2 text-xs">
          <div id="exportFsTitle" className="font-semibold truncate" dir="ltr" />
          <button
            id="btnCloseExportFs"
            type="button"
            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold cursor-pointer"
          >
            ✕ ESC
          </button>
        </div>
        <div id="exportFsBody" className="flex-1 overflow-auto p-4 flex items-center justify-center" dir="ltr" />
      </div>

      {/* Dedicated 1:1 True-Scale Print Container */}
      <div id="printSheetContainer" />

      {/* Fullscreen Live Beamer / Projector Calibration Overlay */}
      <div id="liveBeamerOverlay" className="hidden fixed inset-0 z-50 bg-black text-white flex flex-col select-none">
        <div
          id="beamerToolbar"
          className="shrink-0 bg-zinc-950/95 border-b border-zinc-800 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span id="lblBeamerLiveTitle" className="font-semibold text-cyan-400" />
            <select
              id="beamerPieceSelect"
              className="h-8 px-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white text-xs"
            />
            <div className="inline-flex items-center gap-1" dir="ltr">
              <button id="beamerCalDown" type="button" className="h-8 px-2 rounded-md bg-zinc-800 hover:bg-zinc-700 cursor-pointer">
                −1%
              </button>
              <button id="beamerCalDownFine" type="button" className="h-8 px-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 cursor-pointer">
                −0.2%
              </button>
              <span id="beamerPxPerCm" className="font-mono px-2 text-cyan-300">
                37.8 px/cm
              </span>
              <button id="beamerCalUpFine" type="button" className="h-8 px-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 cursor-pointer">
                +0.2%
              </button>
              <button id="beamerCalUp" type="button" className="h-8 px-2 rounded-md bg-zinc-800 hover:bg-zinc-700 cursor-pointer">
                +1%
              </button>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button id="beamerRotate" type="button" className="h-8 px-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 cursor-pointer" />
            <button id="beamerMirror" type="button" className="h-8 px-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 cursor-pointer" />
            <button id="beamerInvert" type="button" className="h-8 px-2.5 rounded-md bg-zinc-800 hover:bg-zinc-700 cursor-pointer" />
            <div className="inline-flex items-center gap-1.5 px-1" id="beamerColors">
              <button data-bc="#ffffff" type="button" className="w-5 h-5 rounded-full border border-zinc-400 bg-white cursor-pointer" title="White" />
              <button data-bc="#22d3ee" type="button" className="w-5 h-5 rounded-full border border-zinc-400 bg-[#22d3ee] cursor-pointer" title="Cyan" />
              <button data-bc="#4ade80" type="button" className="w-5 h-5 rounded-full border border-zinc-400 bg-[#4ade80] cursor-pointer" title="Green" />
              <button data-bc="#facc15" type="button" className="w-5 h-5 rounded-full border border-zinc-400 bg-[#facc15] cursor-pointer" title="Yellow" />
              <button data-bc="#f472b6" type="button" className="w-5 h-5 rounded-full border border-zinc-400 bg-[#f472b6] cursor-pointer" title="Magenta" />
              <button data-bc="#000000" type="button" className="w-5 h-5 rounded-full border border-zinc-400 bg-black cursor-pointer" title="Black" />
            </div>
            <button id="beamerClose" type="button" className="h-8 px-3 rounded-md bg-red-600 hover:bg-red-500 font-semibold text-white cursor-pointer">
              ✕ ESC
            </button>
          </div>
        </div>
        <div id="beamerStage" dir="ltr" className="flex-1 relative overflow-hidden canvas-grab">
          <svg id="beamerSvg" className="w-full h-full block" xmlns="http://www.w3.org/2000/svg" />
          <div
            id="beamerHelpBar"
            className="absolute bottom-3 start-3 px-3 py-1.5 rounded-lg bg-zinc-950/85 border border-zinc-700 text-xs text-zinc-300 pointer-events-none"
          />
        </div>
      </div>
      {/* AI Photo-to-Pattern Extraction Modal */}
      <PhotoPatternModal
        open={photoModalOpen}
        lang={lang}
        measurements={liveMeasurements}
        activeSize={liveSize}
        onClose={() => setPhotoModalOpen(false)}
        onApplyPlan={(plan: ExtractedPatternPlan) => {
          window.dispatchEvent(new CustomEvent('studio:apply-extracted-pattern', { detail: plan }));
        }}
      />
      {/* Modular Pattern Assembler ("مُجمّع الباترون") */}
      {assemblerOpen && (
        <div className="fixed inset-0 z-40 flex flex-col bg-[var(--background)]">
          <PatternAssembler
            onBackToStudio={() => setAssemblerOpen(false)}
            onNavigateArea={(area) => {
              if (area === 'workspace') setWorkspaceInitialTab('archive');
              setAssemblerOpen(area === 'assembler');
              setWorkspaceOpen(area === 'workspace');
            }}
            onOpenCatalog={() => {
              setWorkspaceInitialTab('catalog');
              setAssemblerOpen(false);
              setWorkspaceOpen(true);
            }}
            initialPayload={pendingAssemblyPayload}
            onConsumeInitialPayload={() => setPendingAssemblyPayload(null)}
          />
        </div>
      )}
      {/* Archive, Calendar & Starter Catalog ("الأرشيف والمواعيد") */}
      {workspaceOpen && (
        <div className="fixed inset-0 z-40 flex flex-col bg-[var(--background)]">
          <WorkspacePanel
            onBackToStudio={() => setWorkspaceOpen(false)}
            onNavigateArea={(area) => {
              setAssemblerOpen(area === 'assembler');
              setWorkspaceOpen(area === 'workspace');
            }}
            initialTab={workspaceInitialTab}
            onOpenInAssembler={(payload) => {
              setPendingAssemblyPayload(payload);
              setWorkspaceOpen(false);
              setAssemblerOpen(true);
            }}
          />
        </div>
      )}
    </>
  );
}
