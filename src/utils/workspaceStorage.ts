import type { BaseMeasurements, SavedPatternPart } from '../types/patternPart';

export const WORKSPACE_STORAGE_KEY = 'alkurdi_workspace_v1';

export type ProjectStatus = 'draft' | 'cutting' | 'sewing' | 'fitting' | 'ready' | 'delivered';

export const PROJECT_STATUS_META: Array<{ key: ProjectStatus; labelAr: string; badgeClass: string }> = [
  { key: 'draft', labelAr: 'مسودة', badgeClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30' },
  { key: 'cutting', labelAr: 'قيد القص', badgeClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/30' },
  { key: 'sewing', labelAr: 'قيد الخياطة', badgeClass: 'bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-500/30' },
  { key: 'fitting', labelAr: 'بروفة', badgeClass: 'bg-purple-500/15 text-purple-800 dark:text-purple-200 border-purple-500/30' },
  { key: 'ready', labelAr: 'جاهز', badgeClass: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/30' },
  { key: 'delivered', labelAr: 'مُسلّم', badgeClass: 'bg-teal-500/15 text-teal-800 dark:text-teal-200 border-teal-500/30' },
];

export interface AssemblySnapshot {
  partIds: string[];
  partTitles: string[];
  catalogTemplateId?: string;
  targetMeasurements: BaseMeasurements;
  seamAllowanceCm: 0 | 1 | 1.5 | 2;
  splitCorsetPanels: boolean;
  fabricWidthCm?: number;
  fabricLayout?: 'folded' | 'open';
  customParts?: SavedPatternPart[];
}

export interface ArchiveProject {
  id: string;
  title: string;
  status: ProjectStatus;
  notes: string;
  customerId?: string;
  customerName?: string;
  imageDataUrl?: string;
  previewSvg?: string;
  assemblySnapshot?: AssemblySnapshot;
  tags?: string[];
  createdAt: string;
  updatedAt: string;
}

export type EventType = 'measure' | 'fitting1' | 'fitting2' | 'delivery' | 'task';

export const EVENT_TYPE_META: Array<{ key: EventType; labelAr: string; dotColor: string }> = [
  { key: 'measure', labelAr: 'أخذ مقاسات', dotColor: '#0284c7' },
  { key: 'fitting1', labelAr: 'بروفة أولى', dotColor: '#9333ea' },
  { key: 'fitting2', labelAr: 'بروفة نهائية', dotColor: '#d97706' },
  { key: 'delivery', labelAr: 'تسليم', dotColor: '#16a34a' },
  { key: 'task', labelAr: 'مهمة أخرى', dotColor: '#64748b' },
];

export interface WorkshopEvent {
  id: string;
  title: string;
  type: EventType;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  projectId?: string;
  customerName?: string;
  notes?: string;
  done: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceStorePayload {
  version: 1;
  projects: ArchiveProject[];
  events: WorkshopEvent[];
}

export function loadWorkspace(): { projects: ArchiveProject[]; events: WorkshopEvent[]; error?: string } {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return { projects: [], events: [] };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { projects: [], events: [], error: 'بيانات الأرشيف المحلية تالفة.' };
    }
    return {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
    };
  } catch (err) {
    console.warn('[workspaceStorage] loadWorkspace failed:', err);
    return { projects: [], events: [], error: 'تعذر قراءة بيانات الأرشيف والمواعيد من المتصفح.' };
  }
}

export function saveWorkspace(
  projects: ArchiveProject[],
  events: WorkshopEvent[],
): { ok: boolean; error?: string } {
  try {
    const payload: WorkspaceStorePayload = { version: 1, projects, events };
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(payload));
    return { ok: true };
  } catch (err: any) {
    console.warn('[workspaceStorage] saveWorkspace failed:', err);
    const isQuota = err?.name === 'QuotaExceededError' || String(err?.message || '').toLowerCase().includes('quota');
    return {
      ok: false,
      error: isQuota
        ? 'ذاكرة المتصفح ممتلئة! يرجى تصدير نسخة احتياطية JSON وحذف بعض الصور أو المشاريع القديمة.'
        : 'تعذر حفظ البيانات في ذاكرة المتصفح.',
    };
  }
}

/**
 * Compresses an uploaded sketch/project image to max 480px width JPEG (~0.65 quality)
 * so localStorage stays fast and doesn't hit quota limits.
 */
export function compressSketchImage(file: File, maxWidth = 480, quality = 0.65): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ملف الصورة غير صالح.'));
      img.onload = () => {
        try {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('تعذر معالجة الصورة في المتصفح.'));
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function exportWorkspaceBackup(projects: ArchiveProject[], events: WorkshopEvent[]): void {
  const payload: WorkspaceStorePayload = { version: 1, projects, events };
  const dateStr = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `alkurdi-workspace-${dateStr}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseWorkspaceBackup(
  rawText: string,
): { ok: true; projects: ArchiveProject[]; events: WorkshopEvent[] } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
      return { ok: false, error: 'صيغة ملف النسخة الاحتياطية غير صالحة (يجب أن تكون version: 1).' };
    }
    const projects = Array.isArray(parsed.projects)
      ? parsed.projects.filter((p: any) => p && typeof p === 'object' && typeof p.title === 'string' && p.title.trim())
      : [];
    const events = Array.isArray(parsed.events)
      ? parsed.events.filter((e: any) => e && typeof e === 'object' && typeof e.title === 'string' && typeof e.date === 'string')
      : [];
    return { ok: true, projects, events };
  } catch (err) {
    console.warn('[workspaceStorage] parseWorkspaceBackup failed:', err);
    return { ok: false, error: 'تعذر قراءة ملف JSON — تأكد أن الملف غير تالف.' };
  }
}

export function mergeById<T extends { id: string; updatedAt?: string }>(current: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of current) map.set(item.id, item);
  for (const inc of incoming) {
    const ex = map.get(inc.id);
    if (!ex) {
      map.set(inc.id, inc);
    } else {
      const exTs = Date.parse(ex.updatedAt || '') || 0;
      const incTs = Date.parse(inc.updatedAt || '') || 0;
      if (incTs >= exTs) map.set(inc.id, inc);
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0),
  );
}

function escapeIcsText(s: string): string {
  return String(s || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function exportEventsToIcs(events: WorkshopEvent[]): void {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Alkurdi Studio Pro//Workshop Calendar//AR',
    'CALSCALE:GREGORIAN',
  ];

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  for (const ev of events) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ev.date)) continue;
    const dCompact = ev.date.replace(/-/g, '');
    const typeLabel = EVENT_TYPE_META.find((m) => m.key === ev.type)?.labelAr || 'موعد';
    const summary = `${typeLabel}: ${ev.title}${ev.customerName ? ` (${ev.customerName})` : ''}`;
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@alkurdi-studio-pro`);
    lines.push(`DTSTAMP:${stamp}`);
    if (ev.time && /^\d{2}:\d{2}$/.test(ev.time)) {
      const tCompact = ev.time.replace(':', '') + '00';
      lines.push(`DTSTART:${dCompact}T${tCompact}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${dCompact}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    if (ev.notes) lines.push(`DESCRIPTION:${escapeIcsText(ev.notes)}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'alkurdi-termine.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
