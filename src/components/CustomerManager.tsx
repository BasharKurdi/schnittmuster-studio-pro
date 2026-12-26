import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_BASE_MEASUREMENTS, type BaseMeasurements } from '../types/patternPart';
import {
  checkMeasurementWarnings,
  deleteCustomer,
  duplicateCustomer,
  exportCustomersBackup,
  filterCustomers,
  loadCustomers,
  mergeCustomersLists,
  parseCustomersBackup,
  saveCustomers,
  upsertCustomer,
  type CustomerProfile,
  type ExtraCustomerMeasurements,
} from '../utils/customerStorage';

export interface CustomerManagerProps {
  open: boolean;
  onClose: () => void;
  onApplyCustomer: (customer: CustomerProfile) => void;
  initialMeasurements?: BaseMeasurements;
}

const BASE_MEAS_FIELDS: Array<[keyof BaseMeasurements, string]> = [
  ['bustCm', 'الصدر'],
  ['waistCm', 'الخصر'],
  ['hipCm', 'الورك'],
  ['shoulderCm', 'الكتف'],
  ['armLengthCm', 'طول الذراع'],
  ['neckCm', 'الرقبة'],
  ['backLengthCm', 'طول الظهر'],
];

export const CustomerManager: React.FC<CustomerManagerProps> = ({
  open,
  onClose,
  onApplyCustomer,
  initialMeasurements,
}) => {
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [search, setSearch] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  // Import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImport, setPendingImport] = useState<CustomerProfile[] | null>(null);

  // Form state (null = list mode, object = create/edit mode)
  const [editingForm, setEditingForm] = useState<{
    id?: string;
    name: string;
    phone: string;
    notes: string;
    measurements: BaseMeasurements;
    extraMeasurements: ExtraCustomerMeasurements;
    historyNote: string;
  } | null>(null);
  const [showExtraFields, setShowExtraFields] = useState(false);

  useEffect(() => {
    if (!open) return;
    const loaded = loadCustomers();
    setCustomers(loaded.customers);
    if (loaded.error) setStatusMsg({ kind: 'err', text: loaded.error });
    else setStatusMsg(null);
    setConfirmDeleteId(null);
    setPendingImport(null);
  }, [open]);

  const filtered = useMemo(() => filterCustomers(customers, search), [customers, search]);

  const formWarnings = useMemo(
    () => (editingForm ? checkMeasurementWarnings(editingForm.measurements) : []),
    [editingForm],
  );

  if (!open) return null;

  const openNewForm = () => {
    setEditingForm({
      name: '',
      phone: '',
      notes: '',
      measurements: { ...(initialMeasurements || DEFAULT_BASE_MEASUREMENTS) },
      extraMeasurements: {},
      historyNote: '',
    });
    setShowExtraFields(false);
    setStatusMsg(null);
  };

  const openEditForm = (c: CustomerProfile) => {
    setEditingForm({
      id: c.id,
      name: c.name,
      phone: c.phone || '',
      notes: c.notes || '',
      measurements: { ...c.measurements },
      extraMeasurements: { ...(c.extraMeasurements || {}) },
      historyNote: '',
    });
    setShowExtraFields(Boolean(c.extraMeasurements && Object.values(c.extraMeasurements).some((v) => v)));
    setStatusMsg(null);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingForm) return;
    if (!editingForm.name.trim()) {
      setStatusMsg({ kind: 'err', text: 'يرجى إدخال اسم الزبونة أولاً.' });
      return;
    }
    const res = upsertCustomer(customers, {
      id: editingForm.id,
      name: editingForm.name,
      phone: editingForm.phone,
      notes: editingForm.notes,
      measurements: editingForm.measurements,
      extraMeasurements: editingForm.extraMeasurements,
      historyNote: editingForm.historyNote,
    });
    setCustomers(res.customers);
    if (res.error) {
      setStatusMsg({ kind: 'err', text: res.error });
    } else {
      setStatusMsg({ kind: 'ok', text: editingForm.id ? '✓ تم تحديث بيانات الزبونة.' : '✓ تم حفظ الزبونة الجديدة.' });
      setEditingForm(null);
    }
  };

  const handleDuplicate = (id: string) => {
    const res = duplicateCustomer(customers, id);
    setCustomers(res.customers);
    setStatusMsg(res.error ? { kind: 'err', text: res.error } : { kind: 'ok', text: '✓ تم نسخ ملف الزبونة.' });
  };

  const handleConfirmDelete = (id: string) => {
    const res = deleteCustomer(customers, id);
    setCustomers(res.customers);
    setConfirmDeleteId(null);
    setStatusMsg(res.error ? { kind: 'err', text: res.error } : { kind: 'ok', text: '✓ تم حذف الزبونة.' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCustomersBackup(text);
      if (!parsed.ok) {
        setStatusMsg({ kind: 'err', text: parsed.error });
        setPendingImport(null);
        return;
      }
      setPendingImport(parsed.customers);
      setStatusMsg(null);
    } catch (err) {
      console.warn('[CustomerManager] Import file read failed:', err);
      setStatusMsg({ kind: 'err', text: 'تعذر قراءة الملف المختار.' });
    }
  };

  const applyImport = (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    const next = mode === 'merge' ? mergeCustomersLists(customers, pendingImport) : pendingImport;
    const res = saveCustomers(next);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error || 'تعذر حفظ البيانات المستوردة.' });
      return;
    }
    setCustomers(next);
    setPendingImport(null);
    setStatusMsg({
      kind: 'ok',
      text:
        mode === 'merge'
          ? `✓ تم دمج النسخة الاحتياطية بنجاح (الإجمالي الآن: ${next.length} زبونة).`
          : `✓ تم استبدال القائمة بالنسخة الاحتياطية (${next.length} زبونة).`,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 overflow-x-hidden"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] rounded-2xl border border-[var(--border)] bg-[var(--card)] text-[var(--foreground)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold">الزبونات والمقاسات</h3>
              <span className="px-2 py-0.5 rounded-full bg-[var(--secondary)] text-[11px] font-semibold">
                {customers.length}
              </span>
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)] mt-1">
              البيانات محفوظة محليًا على هذا الجهاز فقط — يُنصح بتصدير نسخة احتياطية JSON دوريًا حتى لا تضيع عند مسح بيانات المتصفح.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-base font-bold shrink-0 cursor-pointer"
          >
            ×
          </button>
        </div>

        {/* Status message */}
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

        {/* Pending Import Confirmation */}
        {pendingImport && (
          <div className="mx-4 mt-2.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>
              تم العثور على <strong>{pendingImport.length}</strong> زبونة في ملف النسخة الاحتياطية. كيف تريد الاستيراد؟
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyImport('merge')}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
              >
                دمج مع الحالية
              </button>
              <button
                type="button"
                onClick={() => applyImport('replace')}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
              >
                استبدال الكل
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {editingForm ? (
            /* Create / Edit Form */
            <form onSubmit={handleSaveForm} className="space-y-3 text-xs">
              <div className="flex items-center justify-between pb-1 border-b border-[var(--border)]">
                <h4 className="font-bold text-sm">
                  {editingForm.id ? 'تعديل بيانات الزبونة' : 'إضافة زبونة جديدة'}
                </h4>
                <button
                  type="button"
                  onClick={() => setEditingForm(null)}
                  className="text-xs text-[var(--muted-foreground)] hover:underline cursor-pointer"
                >
                  ← العودة للقائمة
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">الاسم *</span>
                  <input
                    type="text"
                    required
                    value={editingForm.name}
                    onChange={(e) => setEditingForm({ ...editingForm, name: e.target.value })}
                    placeholder="مثلاً: سارة الأحمد"
                    className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">الهاتف (اختياري)</span>
                  <input
                    type="text"
                    value={editingForm.phone}
                    onChange={(e) => setEditingForm({ ...editingForm, phone: e.target.value })}
                    placeholder="017..."
                    className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5"
                  />
                </label>
                <label className="sm:col-span-2 flex flex-col gap-1">
                  <span className="font-semibold">ملاحظات (اختياري)</span>
                  <input
                    type="text"
                    value={editingForm.notes}
                    onChange={(e) => setEditingForm({ ...editingForm, notes: e.target.value })}
                    placeholder="مثلاً: تفضل قصة مريحة عند الأكمام"
                    className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5"
                  />
                </label>
              </div>

              <div className="rounded-xl border border-[var(--border)] p-3 space-y-2">
                <div className="font-bold">المقاسات الأساسية (سم)</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {BASE_MEAS_FIELDS.map(([key, label]) => (
                    <label key={key} className="flex flex-col gap-0.5">
                      <span className="text-[11px] text-[var(--muted-foreground)]">{label}</span>
                      <input
                        type="number"
                        step="0.5"
                        value={editingForm.measurements[key]}
                        onChange={(e) =>
                          setEditingForm({
                            ...editingForm,
                            measurements: {
                              ...editingForm.measurements,
                              [key]: Number(e.target.value) || 0,
                            },
                          })
                        }
                        className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Extra Measurements Collapsible */}
              <div className="rounded-xl border border-[var(--border)] p-2.5 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowExtraFields((v) => !v)}
                  className="w-full flex items-center justify-between font-semibold cursor-pointer"
                >
                  <span>مقاسات إضافية (اختياري)</span>
                  <span>{showExtraFields ? '▲' : '▼'}</span>
                </button>
                {showExtraFields && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    {(
                      [
                        ['dressLengthCm', 'طول الفستان'],
                        ['skirtLengthCm', 'طول التنورة'],
                        ['upperArmCm', 'محيط أعلى الذراع'],
                        ['wristCm', 'محيط المعصم'],
                      ] as Array<[keyof ExtraCustomerMeasurements, string]>
                    ).map(([k, lbl]) => (
                      <label key={k} className="flex flex-col gap-0.5">
                        <span className="text-[11px] text-[var(--muted-foreground)]">{lbl}</span>
                        <input
                          type="number"
                          step="0.5"
                          value={editingForm.extraMeasurements[k] ?? ''}
                          onChange={(e) =>
                            setEditingForm({
                              ...editingForm,
                              extraMeasurements: {
                                ...editingForm.extraMeasurements,
                                [k]: e.target.value ? Number(e.target.value) : undefined,
                              },
                            })
                          }
                          className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {editingForm.id && (
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">ملاحظة للقياس الجديد (اختياري — تُحفظ في سجل المقاسات)</span>
                  <input
                    type="text"
                    value={editingForm.historyNote}
                    onChange={(e) => setEditingForm({ ...editingForm, historyNote: e.target.value })}
                    placeholder="مثلاً: قياس بروفة فستان الزفاف"
                    className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5"
                  />
                </label>
              )}

              {/* Non-blocking plausibility warnings */}
              {formWarnings.length > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-1 text-[11px] text-amber-900 dark:text-amber-200">
                  <div className="font-semibold">تنبيهات فحص المقاسات (لا تمنع الحفظ):</div>
                  {formWarnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingForm(null)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  💾 حفظ الزبونة
                </button>
              </div>
            </form>
          ) : (
            /* List Mode */
            <>
              {/* Search & Action Bar */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="بحث بالاسم أو الهاتف..."
                  className="flex-1 min-w-[180px] rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5"
                />
                <button
                  type="button"
                  onClick={openNewForm}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  + زبونة جديدة
                </button>
                <button
                  type="button"
                  onClick={() => exportCustomersBackup(customers)}
                  disabled={customers.length === 0}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] disabled:opacity-40 cursor-pointer"
                >
                  ⬇ تصدير نسخة احتياطية (JSON)
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer"
                >
                  ⬆ استيراد نسخة احتياطية (JSON)
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </div>

              {/* Customers List */}
              {filtered.length === 0 ? (
                <div className="text-center py-10 text-xs text-[var(--muted-foreground)] space-y-2">
                  <p>{customers.length === 0 ? 'لا توجد زبونات محفوظات بعد.' : 'لا توجد نتائج مطابقة للبحث.'}</p>
                  {customers.length === 0 && (
                    <button
                      type="button"
                      onClick={openNewForm}
                      className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] font-semibold cursor-pointer"
                    >
                      + إضافة أول زبونة
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {filtered.map((c) => {
                    const isDelConfirm = confirmDeleteId === c.id;
                    const isHistOpen = expandedHistoryId === c.id;
                    const histCount = Array.isArray(c.history) ? c.history.length : 0;
                    return (
                      <div
                        key={c.id}
                        className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-sm">{c.name}</span>
                              {c.phone && (
                                <span className="text-[11px] text-[var(--muted-foreground)] font-mono" dir="ltr">
                                  {c.phone}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                              <span>
                                صدر {c.measurements.bustCm} / خصر {c.measurements.waistCm} / ورك {c.measurements.hipCm} سم
                              </span>
                              <span>تحديث: {(c.updatedAt || '').slice(0, 10)}</span>
                            </div>
                            {c.notes && <div className="text-[11px] text-[var(--muted-foreground)] mt-0.5">{c.notes}</div>}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onApplyCustomer(c);
                                onClose();
                              }}
                              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                            >
                              تطبيق المقاسات
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditForm(c)}
                              className="px-2 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer"
                            >
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicate(c.id)}
                              className="px-2 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer"
                            >
                              نسخ
                            </button>
                            {isDelConfirm ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleConfirmDelete(c.id)}
                                  className="px-2 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                                >
                                  تأكيد الحذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1.5 rounded-lg border border-[var(--border)] cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(c.id)}
                                className="px-2 py-1.5 rounded-lg border border-rose-500/30 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                              >
                                حذف
                              </button>
                            )}
                          </div>
                        </div>

                        {histCount > 0 && (
                          <div className="pt-1 border-t border-[var(--border)]">
                            <button
                              type="button"
                              onClick={() => setExpandedHistoryId(isHistOpen ? null : c.id)}
                              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            >
                              {isHistOpen ? '▲ إخفاء سجل المقاسات' : `▼ سجل المقاسات (${histCount})`}
                            </button>
                            {isHistOpen && (
                              <div className="mt-1.5 space-y-1">
                                {c.history!.map((h, i) => (
                                  <div
                                    key={i}
                                    className="text-[10px] text-[var(--muted-foreground)] bg-[var(--card)] border border-[var(--border)] rounded px-2 py-1 flex flex-wrap justify-between gap-2"
                                  >
                                    <span>
                                      {(h.date || '').slice(0, 10)} — صدر {h.measurements.bustCm} / خصر {h.measurements.waistCm} / ورك {h.measurements.hipCm}
                                    </span>
                                    {h.note && <span className="font-semibold text-[var(--foreground)]">{h.note}</span>}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default CustomerManager;
