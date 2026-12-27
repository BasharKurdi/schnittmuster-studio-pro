import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getSlotLabelAr } from '../types/patternPart';
import { CUSTOMERS_CHANGED_EVENT, loadCustomers, type CustomerProfile } from '../utils/customerStorage';
import { STARTER_CATALOG, type StarterTemplate } from '../utils/starterCatalog';
import { AppHeader, type AppArea } from './AppHeader';
import {
  EVENT_TYPE_META,
  PROJECT_STATUS_META,
  compressSketchImage,
  exportEventsToIcs,
  exportWorkspaceBackup,
  loadWorkspace,
  mergeById,
  parseWorkspaceBackup,
  saveWorkspace,
  type ArchiveProject,
  type AssemblySnapshot,
  type EventType,
  type ProjectStatus,
  type WorkshopEvent,
} from '../utils/workspaceStorage';

export interface WorkspacePanelProps {
  onBackToStudio: () => void;
  onNavigateArea?: (area: AppArea) => void;
  initialTab?: 'archive' | 'calendar' | 'catalog';
  onOpenInAssembler: (payload: {
    sourceLabel: string;
    snapshot: AssemblySnapshot;
    customerName?: string;
  }) => void;
}

const WEEKDAYS_AR = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatMonthYearAr(year: number, monthIndex: number): string {
  try {
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      month: 'long',
      year: 'numeric',
    }).format(new Date(year, monthIndex, 1));
  } catch {
    return `${year} / ${String(monthIndex + 1).padStart(2, '0')}`;
  }
}

function formatFullDateAr(iso: string): string {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return iso;
  try {
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(parts[0], parts[1] - 1, parts[2]));
  } catch {
    return iso;
  }
}

export const WorkspacePanel: React.FC<WorkspacePanelProps> = ({
  onBackToStudio,
  onNavigateArea,
  initialTab,
  onOpenInAssembler,
}) => {
  const [subTab, setSubTab] = useState<'archive' | 'calendar' | 'catalog'>(initialTab || 'archive');
  useEffect(() => {
    if (initialTab) setSubTab(initialTab);
  }, [initialTab]);
  const [projects, setProjects] = useState<ArchiveProject[]>([]);
  const [events, setEvents] = useState<WorkshopEvent[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Backup import state & dropdown
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [backupMenuOpen, setBackupMenuOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<{ projects: ArchiveProject[]; events: WorkshopEvent[] } | null>(null);
  const [catalogDifficulty, setCatalogDifficulty] = useState<'all' | 'سهل' | 'متوسط' | 'متقدم'>('all');

  // Live-synced customer list for optional dropdown linking
  const [customers, setCustomers] = useState<CustomerProfile[]>(() => loadCustomers().customers);
  useEffect(() => {
    const refresh = () => setCustomers(loadCustomers().customers);
    window.addEventListener(CUSTOMERS_CHANGED_EVENT, refresh);
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'alkurdi_customers_v1') refresh();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(CUSTOMERS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Archive filters & form
  const [projSearch, setProjSearch] = useState('');
  const [projStatusFilter, setProjStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [confirmDeleteProjId, setConfirmDeleteProjId] = useState<string | null>(null);
  const [projForm, setProjForm] = useState<{
    id?: string;
    title: string;
    status: ProjectStatus;
    notes: string;
    customerId: string;
    customerName: string;
    imageDataUrl?: string;
    tagsText: string;
  } | null>(null);

  // Calendar state
  const now = new Date();
  const [calYear, setCalYear] = useState<number>(now.getFullYear());
  const [calMonth, setCalMonth] = useState<number>(now.getMonth()); // 0..11
  const [selectedDate, setSelectedDate] = useState<string>(todayIso());
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);
  const [eventForm, setEventForm] = useState<{
    id?: string;
    title: string;
    type: EventType;
    date: string;
    time: string;
    projectId: string;
    customerName: string;
    notes: string;
    done: boolean;
  } | null>(null);

  useEffect(() => {
    const loaded = loadWorkspace();
    setProjects(loaded.projects);
    setEvents(loaded.events);
    if (loaded.error) setStatusMsg({ kind: 'err', text: loaded.error });
  }, []);

  const persist = (nextProjects: ArchiveProject[], nextEvents: WorkshopEvent[], okText?: string) => {
    const res = saveWorkspace(nextProjects, nextEvents);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error || 'تعذر الحفظ المحلي.' });
      return false;
    }
    setProjects(nextProjects);
    setEvents(nextEvents);
    if (okText) setStatusMsg({ kind: 'ok', text: okText });
    return true;
  };

  // Backup Import
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseWorkspaceBackup(text);
      if (!parsed.ok) {
        setStatusMsg({ kind: 'err', text: parsed.error });
        return;
      }
      setPendingImport({ projects: parsed.projects, events: parsed.events });
      setStatusMsg(null);
    } catch (err) {
      console.warn('[WorkspacePanel] Import read failed:', err);
      setStatusMsg({ kind: 'err', text: 'تعذر قراءة ملف النسخة الاحتياطية.' });
    }
  };

  const applyWorkspaceImport = (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    const nextP = mode === 'merge' ? mergeById(projects, pendingImport.projects) : pendingImport.projects;
    const nextE = mode === 'merge' ? mergeById(events, pendingImport.events) : pendingImport.events;
    if (persist(nextP, nextE, mode === 'merge' ? '✓ تم دمج النسخة الاحتياطية بنجاح.' : '✓ تم استبدال الأرشيف والمواعيد بنجاح.')) {
      setPendingImport(null);
    }
  };

  // Archive Handlers
  const filteredProjects = useMemo(() => {
    const q = projSearch.trim().toLowerCase();
    return projects.filter((p) => {
      if (projStatusFilter !== 'all' && p.status !== projStatusFilter) return false;
      if (!q) return true;
      const hay = `${p.title} ${p.notes} ${p.customerName || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [projects, projSearch, projStatusFilter]);

  const handleSketchUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !projForm) return;
    try {
      const compressed = await compressSketchImage(file, 480, 0.65);
      setProjForm({ ...projForm, imageDataUrl: compressed });
    } catch (err: any) {
      setStatusMsg({ kind: 'err', text: String(err?.message || 'تعذر ضغط الصورة.') });
    }
  };

  const handleSaveProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projForm || !projForm.title.trim()) return;
    const nowIso = new Date().toISOString();
    const tags = projForm.tagsText
      .split(/[,،]/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 8);
    const existing = projForm.id ? projects.find((p) => p.id === projForm.id) : undefined;
    const item: ArchiveProject = {
      ...(existing || {}),
      id: existing?.id || `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: projForm.title.trim(),
      status: projForm.status,
      notes: projForm.notes.trim(),
      customerId: projForm.customerId || undefined,
      customerName: projForm.customerName.trim() || undefined,
      imageDataUrl: projForm.imageDataUrl,
      tags,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    const next = existing ? projects.map((p) => (p.id === existing.id ? item : p)) : [item, ...projects];
    if (persist(next, events, existing ? '✓ تم تحديث المشروع.' : '✓ تم حفظ المشروع في الأرشيف.')) {
      setProjForm(null);
    }
  };

  const handleDuplicateProject = (p: ArchiveProject) => {
    const nowIso = new Date().toISOString();
    const copy: ArchiveProject = {
      ...p,
      id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${p.title} (نسخة)`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    persist([copy, ...projects], events, '✓ تم نسخ المشروع.');
  };

  const handleDeleteProject = (id: string) => {
    persist(projects.filter((p) => p.id !== id), events, '✓ تم حذف المشروع.');
    setConfirmDeleteProjId(null);
  };

  // Calendar Helpers
  const monthDays = useMemo(() => {
    const first = new Date(calYear, calMonth, 1);
    const startDow = first.getDay(); // 0=Sun
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ iso: string | null; dayNum?: number }> = [];
    for (let i = 0; i < startDow; i++) cells.push({ iso: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(calMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ iso: `${calYear}-${mm}-${dd}`, dayNum: d });
    }
    return cells;
  }, [calYear, calMonth]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, WorkshopEvent[]>();
    for (const ev of events) {
      const arr = map.get(ev.date) || [];
      arr.push(ev);
      map.set(ev.date, arr);
    }
    return map;
  }, [events]);

  const upcomingEvents = useMemo(() => {
    return [...events]
      .filter((e) => !e.done)
      .sort((a, b) => `${a.date} ${a.time || ''}`.localeCompare(`${b.date} ${b.time || ''}`))
      .slice(0, 12);
  }, [events]);

  const handleSaveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventForm || !eventForm.title.trim() || !eventForm.date) return;
    const nowIso = new Date().toISOString();
    const existing = eventForm.id ? events.find((ev) => ev.id === eventForm.id) : undefined;
    const item: WorkshopEvent = {
      id: existing?.id || `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: eventForm.title.trim(),
      type: eventForm.type,
      date: eventForm.date,
      time: eventForm.time.trim() || undefined,
      projectId: eventForm.projectId || undefined,
      customerName: eventForm.customerName.trim() || undefined,
      notes: eventForm.notes.trim() || undefined,
      done: eventForm.done,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    const next = existing ? events.map((ev) => (ev.id === existing.id ? item : ev)) : [item, ...events];
    if (persist(projects, next, existing ? '✓ تم تحديث الموعد.' : '✓ تم حفظ الموعد.')) {
      setEventForm(null);
    }
  };

  const handleToggleEventDone = (id: string) => {
    const next = events.map((ev) => (ev.id === id ? { ...ev, done: !ev.done, updatedAt: new Date().toISOString() } : ev));
    persist(projects, next);
  };

  const handleDeleteEvent = (id: string) => {
    persist(projects, events.filter((ev) => ev.id !== id), '✓ تم حذف الموعد.');
    setConfirmDeleteEventId(null);
  };

  const handleUseStarterTemplate = (tpl: StarterTemplate) => {
    const parts = tpl.buildTemplateParts();
    onOpenInAssembler({
      sourceLabel: `قالب محلي جاهز للتعديل: ${tpl.titleAr}`,
      snapshot: {
        partIds: parts.map((p) => p.id),
        partTitles: parts.map((p) => p.nameAr),
        catalogTemplateId: tpl.id,
        targetMeasurements: parts[0]?.baseMeasurements || {
          bustCm: 92,
          waistCm: 74,
          hipCm: 98,
          shoulderCm: 40,
          armLengthCm: 60,
          neckCm: 37,
          backLengthCm: 41,
        },
        seamAllowanceCm: tpl.defaultSeamAllowanceCm,
        splitCorsetPanels: tpl.slots.includes('corset'),
        customParts: parts,
      },
    });
  };

  const today = todayIso();

  return (
    <div className="flex-1 min-h-0 h-full flex flex-col bg-[var(--background)] text-[var(--foreground)] overflow-y-auto overflow-x-hidden" dir="rtl">
      <AppHeader
        activeArea="workspace"
        onNavigate={(area) => {
          if (onNavigateArea) onNavigateArea(area);
          else if (area === 'studio') onBackToStudio();
        }}
      />

      {/* Compact Sub-bar: 3 Workspace Tabs + Unified Backup Dropdown */}
      <div className="px-3 sm:px-4 py-2 border-b border-[var(--border)] bg-[var(--background)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="inline-flex flex-wrap items-center rounded-lg border border-[var(--border)] bg-[var(--card)] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setSubTab('archive')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              subTab === 'archive'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-2xs'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            أرشيف المشاريع ({projects.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('calendar')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              subTab === 'calendar'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-2xs'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            تقويم المواعيد ({events.filter((e) => !e.done).length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('catalog')}
            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
              subTab === 'catalog'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-2xs'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            كتالوج البداية ({STARTER_CATALOG.length} قوالب)
          </button>
        </div>

        <div className="relative text-xs">
          <button
            type="button"
            onClick={() => setBackupMenuOpen((v) => !v)}
            aria-expanded={backupMenuOpen}
            className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] font-semibold text-[var(--foreground)] cursor-pointer"
          >
            نسخ احتياطي ▾
          </button>
          {backupMenuOpen && (
            <div className="absolute left-0 mt-1.5 w-64 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-lg p-1.5 z-30 space-y-1 text-xs">
              <button
                type="button"
                title="تصدير نسخة احتياطية بصيغة JSON"
                onClick={() => {
                  setBackupMenuOpen(false);
                  exportWorkspaceBackup(projects, events);
                }}
                className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-[var(--secondary)] font-medium cursor-pointer"
              >
                ⬇ حفظ نسخة احتياطية
              </button>
              <button
                type="button"
                title="استعادة نسخة احتياطية بصيغة JSON"
                onClick={() => {
                  setBackupMenuOpen(false);
                  importInputRef.current?.click();
                }}
                className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-[var(--secondary)] font-medium cursor-pointer"
              >
                ⬆ استعادة نسخة احتياطية
              </button>
              <div className="border-t border-[var(--border)] pt-1.5 px-2.5 pb-1 text-[10px] text-[var(--muted-foreground)] leading-relaxed">
                البيانات محفوظة على هذا الجهاز — يُنصح بحفظ نسخة احتياطية دوريًا.
              </div>
            </div>
          )}
          <input ref={importInputRef} type="file" accept="application/json,.json" onChange={handleImportFile} className="hidden" />
        </div>
      </div>

      {statusMsg && (
        <div
          className={`mx-4 mt-2.5 rounded-lg px-3 py-2 text-xs border ${
            statusMsg.kind === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-800 dark:text-rose-200'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {pendingImport && (
        <div className="mx-4 mt-2.5 rounded-xl border border-[var(--primary)]/35 bg-[var(--primary)]/5 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span>
            ملف النسخة الاحتياطية يحتوي على <strong>{pendingImport.projects.length}</strong> مشروع و<strong>{pendingImport.events.length}</strong> موعد.
          </span>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => applyWorkspaceImport('merge')} className="px-2.5 py-1 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold cursor-pointer">
              دمج مع الحالي
            </button>
            <button type="button" onClick={() => applyWorkspaceImport('replace')} className="px-2.5 py-1 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold cursor-pointer">
              استبدال الكل
            </button>
            <button type="button" onClick={() => setPendingImport(null)} className="px-2 py-1 rounded-lg border border-[var(--border)] cursor-pointer">
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {subTab === 'archive' && (
          <div className="space-y-3">
            {/* Search, Status Filter & Single Primary CTA */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="text"
                value={projSearch}
                onChange={(e) => setProjSearch(e.target.value)}
                placeholder="بحث في المشاريع أو الملاحظات أو اسم الزبونة..."
                className="flex-1 min-w-[200px] rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5"
              />
              <select
                value={projStatusFilter}
                onChange={(e) => setProjStatusFilter(e.target.value as 'all' | ProjectStatus)}
                className="min-w-[130px] rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5"
              >
                <option value="all">الكل</option>
                {PROJECT_STATUS_META.map((s) => (
                  <option key={s.key} value={s.key}>{s.labelAr}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  setProjForm({
                    title: '',
                    status: 'draft',
                    notes: '',
                    customerId: '',
                    customerName: '',
                    tagsText: '',
                  })
                }
                className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] hover:opacity-95 text-[var(--primary-foreground)] font-semibold cursor-pointer"
              >
                + مشروع جديد
              </button>
            </div>

            {/* Project Form */}
            {projForm && (
              <form onSubmit={handleSaveProject} className="rounded-xl border border-[var(--primary)]/35 bg-[var(--card)] p-3.5 space-y-2.5 text-xs">
                <div className="font-bold text-sm">{projForm.id ? 'تعديل المشروع' : 'مشروع جديد'}</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="font-semibold">عنوان المشروع *</span>
                    <input
                      type="text"
                      required
                      value={projForm.title}
                      onChange={(e) => setProjForm({ ...projForm, title: e.target.value })}
                      className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">الحالة</span>
                    <select
                      value={projForm.status}
                      onChange={(e) => setProjForm({ ...projForm, status: e.target.value as ProjectStatus })}
                      className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5"
                    >
                      {PROJECT_STATUS_META.map((s) => (
                        <option key={s.key} value={s.key}>{s.labelAr}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">الزبونة (اختياري)</span>
                    <select
                      value={projForm.customerId}
                      onChange={(e) => {
                        const c = customers.find((x) => x.id === e.target.value);
                        setProjForm({ ...projForm, customerId: e.target.value, customerName: c?.name || '' });
                      }}
                      className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5"
                    >
                      <option value="">بدون ربط</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">وسوم (مفصولة بفاصلة)</span>
                    <input
                      type="text"
                      value={projForm.tagsText}
                      onChange={(e) => setProjForm({ ...projForm, tagsText: e.target.value })}
                      placeholder="سهرة، دانتيل، كورسيه"
                      className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold">صورة اسكتش (تُضغط تلقائياً)</span>
                    <input type="file" accept="image/*" onChange={handleSketchUpload} className="text-[11px]" />
                  </label>
                  <label className="sm:col-span-3 flex flex-col gap-1">
                    <span className="font-semibold">ملاحظات</span>
                    <textarea
                      rows={2}
                      value={projForm.notes}
                      onChange={(e) => setProjForm({ ...projForm, notes: e.target.value })}
                      className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 resize-none"
                    />
                  </label>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setProjForm(null)} className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer">
                    إلغاء
                  </button>
                  <button type="submit" className="px-4 py-1.5 rounded-lg bg-[var(--primary)] hover:opacity-95 text-[var(--primary-foreground)] font-semibold cursor-pointer">
                    حفظ المشروع
                  </button>
                </div>
              </form>
            )}

            {/* Projects Grid */}
            {filteredProjects.length === 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] py-12 px-6 text-center">
                <div className="max-w-md mx-auto space-y-3">
                  <div className="w-10 h-10 mx-auto rounded-xl bg-[var(--secondary)] flex items-center justify-center text-lg">
                    📁
                  </div>
                  <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                    لا توجد مشاريع محفوظة حالياً — استخدم «+ مشروع جديد» في الأعلى أو ابدأ مباشرة من قالب جاهز.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSubTab('catalog')}
                      className="px-3.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-semibold cursor-pointer"
                    >
                      ابدأ من قالب جاهز ({STARTER_CATALOG.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="px-3.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-semibold cursor-pointer"
                    >
                      استيراد نسخة احتياطية
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {filteredProjects.map((p) => {
                  const stMeta = PROJECT_STATUS_META.find((s) => s.key === p.status) || PROJECT_STATUS_META[0];
                  const isDel = confirmDeleteProjId === p.id;
                  return (
                    <div key={p.id} className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 flex flex-col gap-2 text-xs">
                      <div className="flex items-start gap-2.5">
                        {p.imageDataUrl ? (
                          <img src={p.imageDataUrl} alt={p.title} className="w-16 h-16 rounded-lg object-cover border border-[var(--border)] shrink-0" />
                        ) : p.previewSvg ? (
                          <img
                            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(
                              (() => {
                                const cleaned = p.previewSvg
                                  .replace(/<script[\s\S]*?<\/script>/gi, '')
                                  .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
                                  .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
                                  .replace(/javascript\s*:/gi, '');
                                return /<svg[^>]*\sxmlns=/i.test(cleaned)
                                  ? cleaned
                                  : cleaned.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
                              })(),
                            )}`}
                            alt={p.title}
                            className="w-16 h-16 rounded-lg border border-[var(--border)] bg-white object-contain shrink-0"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-lg border border-[var(--border)] bg-[var(--secondary)] flex items-center justify-center text-[10px] text-[var(--muted-foreground)] shrink-0">
                            اسكتش
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-bold text-sm truncate">{p.title}</span>
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] shrink-0 ${stMeta.badgeClass}`}>
                              {stMeta.labelAr}
                            </span>
                          </div>
                          <div className="text-[10px] text-[var(--muted-foreground)] mt-0.5">
                            {(p.updatedAt || '').slice(0, 10)}
                            {p.customerName ? ` · الزبونة: ${p.customerName}` : ''}
                          </div>
                          {p.notes && <p className="text-[11px] text-[var(--muted-foreground)] mt-1 line-clamp-2">{p.notes}</p>}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--border)]">
                        {p.assemblySnapshot && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenInAssembler({
                                sourceLabel: `تم الفتح من الأرشيف: ${p.title}`,
                                snapshot: p.assemblySnapshot!,
                                customerName: p.customerName,
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-[var(--primary)] hover:opacity-95 text-[var(--primary-foreground)] font-semibold cursor-pointer"
                          >
                            فتح في المُجمّع
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setProjForm({
                              id: p.id,
                              title: p.title,
                              status: p.status,
                              notes: p.notes,
                              customerId: p.customerId || '',
                              customerName: p.customerName || '',
                              imageDataUrl: p.imageDataUrl,
                              tagsText: (p.tags || []).join('، '),
                            })
                          }
                          className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] cursor-pointer"
                        >
                          تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateProject(p)}
                          className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] cursor-pointer"
                        >
                          نسخ
                        </button>
                        {isDel ? (
                          <span className="inline-flex items-center gap-1 mr-auto">
                            <button type="button" onClick={() => handleDeleteProject(p.id)} className="px-2 py-1 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer">
                              تأكيد الحذف
                            </button>
                            <button type="button" onClick={() => setConfirmDeleteProjId(null)} className="px-2 py-1 rounded-lg border border-[var(--border)] cursor-pointer">
                              إلغاء
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProjId(p.id)}
                            className="mr-auto px-2 py-1 rounded-lg border border-rose-500/30 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                          >
                            حذف
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {subTab === 'calendar' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 text-xs items-start">
            {/* Monthly Calendar Grid */}
            <div className="lg:col-span-7 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="الشهر السابق"
                    onClick={() => {
                      if (calMonth === 0) {
                        setCalMonth(11);
                        setCalYear((y) => y - 1);
                      } else setCalMonth((m) => m - 1);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[11px] font-medium cursor-pointer"
                  >
                    → السابق
                  </button>
                  <span className="font-bold text-sm px-2 text-[var(--foreground)] min-w-[110px] text-center">
                    {formatMonthYearAr(calYear, calMonth)}
                  </span>
                  <button
                    type="button"
                    aria-label="الشهر التالي"
                    onClick={() => {
                      if (calMonth === 11) {
                        setCalMonth(0);
                        setCalYear((y) => y + 1);
                      } else setCalMonth((m) => m + 1);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[11px] font-medium cursor-pointer"
                  >
                    التالي ←
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      setCalYear(d.getFullYear());
                      setCalMonth(d.getMonth());
                      setSelectedDate(todayIso());
                    }}
                    className="px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)] text-[11px] font-semibold cursor-pointer"
                  >
                    اليوم
                  </button>
                </div>
                <button
                  type="button"
                  title="تصدير ملف .ics لإضافة المواعيد إلى تقويم الهاتف"
                  onClick={() => exportEventsToIcs(events)}
                  disabled={events.length === 0}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                  <span>حفظ في تقويم الهاتف</span>
                </button>
              </div>

              <div className="text-[11px] text-[var(--muted-foreground)]">
                التنبيهات تظهر داخل التطبيق — يمكنك حفظ المواعيد في تقويم هاتفك بضغطة واحدة.
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[var(--muted-foreground)]">
                {WEEKDAYS_AR.map((w) => (
                  <div key={w} className="py-1">{w}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {monthDays.map((cell, idx) => {
                  if (!cell.iso) return <div key={idx} className="h-12 sm:h-14 rounded-lg bg-[var(--background)]/40" />;
                  const dayEvents = eventsByDate.get(cell.iso) || [];
                  const isSelected = cell.iso === selectedDate;
                  const isToday = cell.iso === today;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => setSelectedDate(cell.iso!)}
                      className={`h-12 sm:h-14 rounded-lg border p-1 flex flex-col items-center justify-between transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[var(--primary)] bg-[var(--primary)]/10 ring-1 ring-[var(--primary)]/40'
                          : isToday
                            ? 'border-[var(--primary)]/70 bg-[var(--primary)]/5'
                            : 'border-[var(--border)] bg-[var(--background)] hover:bg-[var(--secondary)]'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-bold leading-none flex items-center justify-center ${
                          isToday
                            ? 'w-5 h-5 rounded-full bg-[var(--primary)] text-[var(--primary-foreground)]'
                            : 'text-[var(--foreground)] pt-0.5'
                        }`}
                      >
                        {cell.dayNum}
                      </span>
                      {isToday && dayEvents.length === 0 ? (
                        <span className="text-[9px] font-semibold text-[var(--primary)] leading-none">اليوم</span>
                      ) : (
                        <div className="flex items-center gap-0.5 flex-wrap justify-center">
                          {dayEvents.slice(0, 4).map((ev) => {
                            const dot = EVENT_TYPE_META.find((m) => m.key === ev.type)?.dotColor || '#64748b';
                            return <span key={ev.id} className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: dot }} />;
                          })}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Day & Upcoming Events */}
            <div className="lg:col-span-5 space-y-3">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] text-[var(--muted-foreground)] font-medium">مواعيد اليوم المحدد</div>
                    <div className="font-bold text-sm text-[var(--foreground)]">{formatFullDateAr(selectedDate)}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEventForm({
                        title: '',
                        type: 'fitting1',
                        date: selectedDate,
                        time: '',
                        projectId: '',
                        customerName: '',
                        notes: '',
                        done: false,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg bg-[var(--primary)] hover:opacity-95 text-[var(--primary-foreground)] font-semibold text-xs cursor-pointer shrink-0"
                  >
                    + موعد جديد
                  </button>
                </div>

                {eventForm && (
                  <form onSubmit={handleSaveEvent} className="rounded-lg border border-[var(--primary)]/35 bg-[var(--background)] p-2.5 space-y-2">
                    <input
                      type="text"
                      required
                      value={eventForm.title}
                      onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}
                      placeholder="عنوان الموعد *"
                      className="w-full rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={eventForm.type}
                        onChange={(e) => setEventForm({ ...eventForm, type: e.target.value as EventType })}
                        className="rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1"
                      >
                        {EVENT_TYPE_META.map((m) => (
                          <option key={m.key} value={m.key}>{m.labelAr}</option>
                        ))}
                      </select>
                      <input
                        type="date"
                        required
                        value={eventForm.date}
                        onChange={(e) => setEventForm({ ...eventForm, date: e.target.value })}
                        className="rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1"
                      />
                      <input
                        type="time"
                        value={eventForm.time}
                        onChange={(e) => setEventForm({ ...eventForm, time: e.target.value })}
                        className="rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1"
                      />
                      <input
                        type="text"
                        value={eventForm.customerName}
                        onChange={(e) => setEventForm({ ...eventForm, customerName: e.target.value })}
                        placeholder="اسم الزبونة (اختياري)"
                        className="rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1"
                      />
                    </div>
                    <input
                      type="text"
                      value={eventForm.notes}
                      onChange={(e) => setEventForm({ ...eventForm, notes: e.target.value })}
                      placeholder="ملاحظة قصيرة..."
                      className="w-full rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button type="button" onClick={() => setEventForm(null)} className="px-2.5 py-1 rounded border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer">
                        إلغاء
                      </button>
                      <button type="submit" className="px-3 py-1 rounded bg-[var(--primary)] hover:opacity-95 text-[var(--primary-foreground)] font-semibold cursor-pointer">
                        حفظ الموعد
                      </button>
                    </div>
                  </form>
                )}

                {(eventsByDate.get(selectedDate) || []).length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--background)]/60 py-4 px-3 text-center text-xs text-[var(--muted-foreground)]">
                    لا توجد مواعيد مسجّلة في هذا اليوم.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {(eventsByDate.get(selectedDate) || []).map((ev) => (
                      <div key={ev.id} className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-2 flex items-center justify-between gap-2">
                        <label className="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
                          <input type="checkbox" checked={ev.done} onChange={() => handleToggleEventDone(ev.id)} className="mt-0.5" />
                          <div className="min-w-0">
                            <div className={`font-semibold truncate ${ev.done ? 'line-through opacity-60' : ''}`}>
                              {ev.title} {ev.time ? `(${ev.time})` : ''}
                            </div>
                            <div className="text-[10px] text-[var(--muted-foreground)]">
                              {EVENT_TYPE_META.find((m) => m.key === ev.type)?.labelAr}
                              {ev.customerName ? ` · ${ev.customerName}` : ''}
                            </div>
                          </div>
                        </label>
                        {confirmDeleteEventId === ev.id ? (
                          <button type="button" onClick={() => handleDeleteEvent(ev.id)} className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] cursor-pointer">
                            تأكيد
                          </button>
                        ) : (
                          <button type="button" onClick={() => setConfirmDeleteEventId(ev.id)} className="text-rose-600 px-1 cursor-pointer">
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 space-y-2">
                <div className="font-bold text-xs text-[var(--foreground)]">المواعيد القادمة ({upcomingEvents.length})</div>
                {upcomingEvents.length === 0 ? (
                  <div className="text-[11px] text-[var(--muted-foreground)]">لا توجد مواعيد قادمة غير منجزة.</div>
                ) : (
                  upcomingEvents.map((ev) => {
                    const isOverdue = ev.date < today;
                    const isTodayEv = ev.date === today;
                    return (
                      <div
                        key={ev.id}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2 ${
                          isOverdue
                            ? 'border-rose-500/40 bg-rose-500/10'
                            : isTodayEv
                              ? 'border-amber-500/40 bg-amber-500/10'
                              : 'border-[var(--border)] bg-[var(--background)]'
                        }`}
                      >
                        <span className="truncate font-semibold">
                          {formatFullDateAr(ev.date)} {ev.time || ''} — {ev.title}
                        </span>
                        <span className="text-[10px] shrink-0">
                          {isOverdue ? 'متأخر' : isTodayEv ? 'اليوم' : EVENT_TYPE_META.find((m) => m.key === ev.type)?.labelAr}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {subTab === 'catalog' && (
          <div className="space-y-3.5">
            {/* Slim Filter Bar + Subtle Info Note */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(
                  [
                    { key: 'all', label: `الكل (${STARTER_CATALOG.length})` },
                    { key: 'سهل', label: `سهل (${STARTER_CATALOG.filter((t) => t.difficultyAr === 'سهل').length})` },
                    { key: 'متوسط', label: `متوسط (${STARTER_CATALOG.filter((t) => t.difficultyAr === 'متوسط').length})` },
                    { key: 'متقدم', label: `متقدم (${STARTER_CATALOG.filter((t) => t.difficultyAr === 'متقدم').length})` },
                  ] as Array<{ key: 'all' | 'سهل' | 'متوسط' | 'متقدم'; label: string }>
                ).map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setCatalogDifficulty(chip.key)}
                    className={`px-3 py-1 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                      catalogDifficulty === chip.key
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                        : 'bg-[var(--card)] border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-[var(--muted-foreground)]">
                تُولَّد القوالب محليًا للتجربة السريعة — يُنصح بقطعة تجربة للفساتين الضيقة.
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {STARTER_CATALOG.filter((tpl) => catalogDifficulty === 'all' || tpl.difficultyAr === catalogDifficulty).map((tpl) => {
                const previewParts = tpl.buildTemplateParts();
                const diffBadgeClass =
                  tpl.difficultyAr === 'سهل'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                    : tpl.difficultyAr === 'متوسط'
                      ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                      : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-500/20 dark:text-slate-200 dark:border-slate-500/30';
                return (
                  <div
                    key={tpl.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 flex flex-col h-full gap-3 text-xs hover:border-slate-300 transition-colors"
                  >
                    {/* Header: Aligned 2-line Title + Subtle Difficulty Badge */}
                    <div className="flex items-start justify-between gap-2 min-h-[2.5rem]">
                      <h3 className="font-bold text-sm text-[var(--foreground)] leading-snug line-clamp-2">
                        {tpl.titleAr}
                      </h3>
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] shrink-0 font-semibold ${diffBadgeClass}`}>
                        {tpl.difficultyAr}
                      </span>
                    </div>

                    {/* Larger, High-Contrast Pattern Piece Preview */}
                    <div className="h-24 rounded-lg border border-slate-200/80 bg-slate-50/80 px-2.5 py-2 flex items-center justify-center gap-2.5 overflow-hidden">
                      {previewParts.slice(0, 4).map((pp) => (
                        <svg
                          key={pp.id}
                          viewBox={`0 0 ${Math.max(10, pp.geometry.widthCm + 4)} ${Math.max(10, pp.geometry.heightCm + 4)}`}
                          className="h-20 w-auto max-w-[68px] shrink-0"
                        >
                          <g transform="translate(2,2)">
                            <path
                              d={pp.geometry.svgPath}
                              fill={`${pp.color || '#334155'}26`}
                              stroke={pp.color || '#334155'}
                              strokeWidth="0.95"
                            />
                          </g>
                        </svg>
                      ))}
                    </div>

                    {/* Description + Fabric Tip + Slot Tags */}
                    <div className="flex-1 flex flex-col gap-2">
                      <p className="text-xs text-[var(--muted-foreground)] leading-relaxed line-clamp-2 min-h-[2.25rem]">
                        {tpl.descriptionAr}
                      </p>
                      <div className="text-xs text-slate-700 dark:text-slate-300 bg-[var(--background)] rounded-lg border border-[var(--border)] px-2.5 py-1.5 line-clamp-2 min-h-[2.6rem]">
                        {tpl.fabricTipAr}
                      </div>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {tpl.slots.slice(0, 5).map((sl) => (
                          <span
                            key={sl}
                            className="px-2 py-0.5 rounded-md bg-[var(--background)] border border-[var(--border)] text-[11px] text-[var(--muted-foreground)]"
                          >
                            {getSlotLabelAr(sl)}
                          </span>
                        ))}
                        {tpl.slots.length > 5 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-[var(--secondary)] text-[10px] text-[var(--muted-foreground)]">
                            +{tpl.slots.length - 5}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Refined Calm CTA Button */}
                    <button
                      type="button"
                      onClick={() => handleUseStarterTemplate(tpl)}
                      className="w-full py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 hover:bg-[var(--primary)] hover:text-[var(--primary-foreground)] hover:border-[var(--primary)] font-semibold transition-colors cursor-pointer mt-auto"
                    >
                      استخدام القالب
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default WorkspacePanel;
