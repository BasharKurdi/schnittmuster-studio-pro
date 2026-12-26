import { DEFAULT_BASE_MEASUREMENTS, type BaseMeasurements } from '../types/patternPart';

export const CUSTOMERS_STORAGE_KEY = 'alkurdi_customers_v1';

export interface ExtraCustomerMeasurements {
  dressLengthCm?: number;
  skirtLengthCm?: number;
  upperArmCm?: number;
  wristCm?: number;
}

export interface CustomerMeasurementHistoryEntry {
  date: string;
  measurements: BaseMeasurements;
  note?: string;
}

export interface CustomerProfile {
  id: string;
  name: string;
  phone?: string;
  notes?: string;
  measurements: BaseMeasurements;
  extraMeasurements?: ExtraCustomerMeasurements;
  history?: CustomerMeasurementHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomersStorePayload {
  version: 1;
  customers: CustomerProfile[];
}

function isValidNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function normalizeMeasurements(raw: unknown): BaseMeasurements | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const keys: Array<keyof BaseMeasurements> = [
    'bustCm',
    'waistCm',
    'hipCm',
    'shoulderCm',
    'armLengthCm',
    'neckCm',
    'backLengthCm',
  ];
  const out: Partial<BaseMeasurements> = {};
  for (const k of keys) {
    const val = Number(obj[k]);
    if (!isValidNumber(val)) return null;
    out[k] = Math.round(val * 10) / 10;
  }
  return out as BaseMeasurements;
}

export function checkMeasurementWarnings(m: BaseMeasurements): string[] {
  const warnings: string[] = [];
  const entries: Array<[keyof BaseMeasurements, string]> = [
    ['bustCm', 'الصدر'],
    ['waistCm', 'الخصر'],
    ['hipCm', 'الورك'],
    ['shoulderCm', 'الكتف'],
    ['armLengthCm', 'طول الذراع'],
    ['neckCm', 'الرقبة'],
    ['backLengthCm', 'طول الظهر'],
  ];
  for (const [k, label] of entries) {
    const v = m[k];
    if (!Number.isFinite(v) || v < 15 || v > 220) {
      warnings.push(`قيمة «${label}» (${v} سم) تبدو غير معتادة (عادةً بين 15 و 220 سم).`);
    }
  }
  if (Number.isFinite(m.shoulderCm) && (m.shoulderCm < 25 || m.shoulderCm > 65)) {
    warnings.push(`عرض الكتف (${m.shoulderCm} سم) خارج النطاق الشائع (25–65 سم).`);
  }
  if (Number.isFinite(m.neckCm) && (m.neckCm < 25 || m.neckCm > 60)) {
    warnings.push(`محيط الرقبة (${m.neckCm} سم) خارج النطاق الشائع (25–60 سم).`);
  }
  if (Number.isFinite(m.waistCm) && Number.isFinite(m.bustCm) && m.waistCm > m.bustCm + 25) {
    warnings.push(`محيط الخصر (${m.waistCm} سم) أكبر بكثير من محيط الصدر (${m.bustCm} سم) — يرجى التأكد.`);
  }
  return warnings;
}

export function loadCustomers(): { customers: CustomerProfile[]; error?: string } {
  try {
    const raw = localStorage.getItem(CUSTOMERS_STORAGE_KEY);
    if (!raw) return { customers: [] };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.customers)) {
      return { customers: [], error: 'بيانات الزبونات المحفوظة تالفة أو بصيغة غير صالحة.' };
    }
    return { customers: parsed.customers as CustomerProfile[] };
  } catch (err) {
    console.warn('[customerStorage] loadCustomers failed:', err);
    return { customers: [], error: 'تعذر قراءة بيانات الزبونات من ذاكرة المتصفح.' };
  }
}

export function saveCustomers(customers: CustomerProfile[]): { ok: boolean; error?: string } {
  try {
    const payload: CustomersStorePayload = { version: 1, customers };
    localStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify(payload));
    return { ok: true };
  } catch (err) {
    console.warn('[customerStorage] saveCustomers failed:', err);
    return { ok: false, error: 'تعذر الحفظ في المتصفح (ربما الذاكرة المحلية ممتلئة أو التصفح الخاص مفعّل).' };
  }
}

function measurementsChanged(a: BaseMeasurements, b: BaseMeasurements): boolean {
  return (
    a.bustCm !== b.bustCm ||
    a.waistCm !== b.waistCm ||
    a.hipCm !== b.hipCm ||
    a.shoulderCm !== b.shoulderCm ||
    a.armLengthCm !== b.armLengthCm ||
    a.neckCm !== b.neckCm ||
    a.backLengthCm !== b.backLengthCm
  );
}

export function upsertCustomer(
  existingList: CustomerProfile[],
  draft: {
    id?: string;
    name: string;
    phone?: string;
    notes?: string;
    measurements: BaseMeasurements;
    extraMeasurements?: ExtraCustomerMeasurements;
    historyNote?: string;
  },
): { customers: CustomerProfile[]; saved: CustomerProfile; error?: string } {
  const nowIso = new Date().toISOString();
  const cleanName = draft.name.trim();
  const existing = draft.id ? existingList.find((c) => c.id === draft.id) : undefined;

  let saved: CustomerProfile;
  let nextList: CustomerProfile[];

  if (existing) {
    const prevHistory = Array.isArray(existing.history) ? existing.history : [];
    const shouldAppendHistory =
      measurementsChanged(existing.measurements, draft.measurements) || Boolean(draft.historyNote?.trim());
    const nextHistory = shouldAppendHistory
      ? [
          {
            date: nowIso,
            measurements: { ...draft.measurements },
            ...(draft.historyNote?.trim() ? { note: draft.historyNote.trim() } : {}),
          },
          ...prevHistory,
        ].slice(0, 20)
      : prevHistory;

    saved = {
      ...existing,
      name: cleanName,
      phone: draft.phone?.trim() || undefined,
      notes: draft.notes?.trim() || undefined,
      measurements: { ...draft.measurements },
      extraMeasurements: draft.extraMeasurements,
      history: nextHistory,
      updatedAt: nowIso,
    };
    nextList = existingList.map((c) => (c.id === existing.id ? saved : c));
  } else {
    saved = {
      id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      phone: draft.phone?.trim() || undefined,
      notes: draft.notes?.trim() || undefined,
      measurements: { ...draft.measurements },
      extraMeasurements: draft.extraMeasurements,
      history: [
        {
          date: nowIso,
          measurements: { ...draft.measurements },
          note: 'القياس الأولي',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    nextList = [saved, ...existingList];
  }

  const res = saveCustomers(nextList);
  return { customers: nextList, saved, error: res.error };
}

export function duplicateCustomer(
  existingList: CustomerProfile[],
  id: string,
): { customers: CustomerProfile[]; error?: string } {
  const src = existingList.find((c) => c.id === id);
  if (!src) return { customers: existingList };
  const nowIso = new Date().toISOString();
  const copy: CustomerProfile = {
    ...src,
    id: `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `${src.name} (نسخة)`,
    measurements: { ...src.measurements },
    extraMeasurements: src.extraMeasurements ? { ...src.extraMeasurements } : undefined,
    history: [{ date: nowIso, measurements: { ...src.measurements }, note: 'نسخة من ملف سابق' }],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const nextList = [copy, ...existingList];
  const res = saveCustomers(nextList);
  return { customers: nextList, error: res.error };
}

export function deleteCustomer(
  existingList: CustomerProfile[],
  id: string,
): { customers: CustomerProfile[]; error?: string } {
  const nextList = existingList.filter((c) => c.id !== id);
  const res = saveCustomers(nextList);
  return { customers: nextList, error: res.error };
}

export function filterCustomers(list: CustomerProfile[], query: string): CustomerProfile[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((c) => {
    const hay = `${c.name} ${c.phone || ''} ${c.notes || ''}`.toLowerCase();
    return hay.includes(q);
  });
}

export function exportCustomersBackup(customers: CustomerProfile[]): void {
  const payload: CustomersStorePayload = { version: 1, customers };
  const dateStr = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `alkurdi-customers-${dateStr}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseCustomersBackup(
  rawText: string,
): { ok: true; customers: CustomerProfile[] } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1 || !Array.isArray(parsed.customers)) {
      return { ok: false, error: 'صيغة الملف غير صالحة (يجب أن يكون ملف نسخة احتياطية بصيغة version: 1).' };
    }
    const valid: CustomerProfile[] = [];
    for (const item of parsed.customers) {
      if (!item || typeof item !== 'object') continue;
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      const measurements = normalizeMeasurements(item.measurements);
      if (!name || !measurements) continue;
      const nowIso = new Date().toISOString();
      valid.push({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        phone: typeof item.phone === 'string' && item.phone.trim() ? item.phone.trim() : undefined,
        notes: typeof item.notes === 'string' && item.notes.trim() ? item.notes.trim() : undefined,
        measurements,
        extraMeasurements: item.extraMeasurements && typeof item.extraMeasurements === 'object' ? item.extraMeasurements : undefined,
        history: Array.isArray(item.history) ? item.history.slice(0, 20) : undefined,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso,
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso,
      });
    }
    if (valid.length === 0 && parsed.customers.length > 0) {
      return { ok: false, error: 'لم يتم العثور على أي سجل زبونة صالح داخل الملف (تحقق من الاسم والمقاسات).' };
    }
    return { ok: true, customers: valid };
  } catch (err) {
    console.warn('[customerStorage] parseCustomersBackup failed:', err);
    return { ok: false, error: 'تعذر قراءة ملف JSON — يرجى التأكد أن الملف غير تالف.' };
  }
}

export function mergeCustomersLists(
  current: CustomerProfile[],
  incoming: CustomerProfile[],
): CustomerProfile[] {
  const byId = new Map<string, CustomerProfile>();
  for (const c of current) byId.set(c.id, c);
  for (const inc of incoming) {
    const ex = byId.get(inc.id);
    if (!ex) {
      byId.set(inc.id, inc);
    } else {
      const exTime = Date.parse(ex.updatedAt || '') || 0;
      const incTime = Date.parse(inc.updatedAt || '') || 0;
      if (incTime >= exTime) byId.set(inc.id, inc);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0),
  );
}

export { DEFAULT_BASE_MEASUREMENTS };
