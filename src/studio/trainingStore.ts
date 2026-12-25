export interface PhotoMarking {
  id: string;
  label: string;
  color: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  shape?: 'rect' | 'polygon' | 'point';
  points?: Array<{ xPct: number; yPct: number }>;
}

export interface TrainingExample {
  id: string;
  createdAt: number;
  title: string;
  category: string;
  imageDataUrl: string;
  markings: PhotoMarking[];
  summary: string;
  notes?: string;
}

export interface LearnedCorrection {
  id: string;
  createdAt: number;
  category: string;
  rule: string;
}

const DB_NAME = 'alkurdi_ai_training_db';
const DB_VERSION = 1;
const STORE_EXAMPLES = 'examples';
const LS_EXAMPLES_FALLBACK = 'alkurdi_ai_training_examples_fallback_v1';
const LS_CORRECTIONS = 'alkurdi_ai_corrections_v1';

function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function openTrainingDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_EXAMPLES)) {
          db.createObjectStore(STORE_EXAMPLES, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readFallbackExamples(): TrainingExample[] {
  try {
    const raw = localStorage.getItem(LS_EXAMPLES_FALLBACK);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFallbackExamples(list: TrainingExample[]): void {
  try {
    localStorage.setItem(LS_EXAMPLES_FALLBACK, JSON.stringify(list));
  } catch {
    // Ignore quota errors in fallback mode
  }
}

export async function resizeImageDataUrl(dataUrl: string, maxDim = 600): Promise<string> {
  if (!dataUrl || typeof document === 'undefined') return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || maxDim;
        const h = img.naturalHeight || img.height || maxDim;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const tw = Math.max(1, Math.round(w * scale));
        const th = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, tw, th);
        ctx.drawImage(img, 0, 0, tw, th);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export async function listTrainingExamples(): Promise<TrainingExample[]> {
  const db = await openTrainingDb();
  if (!db) {
    return readFallbackExamples().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_EXAMPLES, 'readonly');
      const store = tx.objectStore(STORE_EXAMPLES);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as TrainingExample[]) : [];
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(rows);
      };
      req.onerror = () => resolve(readFallbackExamples());
    } catch {
      resolve(readFallbackExamples());
    }
  });
}

export async function saveTrainingExample(ex: TrainingExample): Promise<TrainingExample> {
  const item: TrainingExample = {
    ...ex,
    id: ex.id || uid('ex'),
    createdAt: ex.createdAt || Date.now(),
    markings: Array.isArray(ex.markings) ? ex.markings : [],
  };
  const db = await openTrainingDb();
  if (!db) {
    const existing = readFallbackExamples().filter((e) => e.id !== item.id);
    existing.unshift(item);
    writeFallbackExamples(existing);
    return item;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_EXAMPLES, 'readwrite');
      const store = tx.objectStore(STORE_EXAMPLES);
      store.put(item);
      tx.oncomplete = () => resolve(item);
      tx.onerror = () => {
        const existing = readFallbackExamples().filter((e) => e.id !== item.id);
        existing.unshift(item);
        writeFallbackExamples(existing);
        resolve(item);
      };
    } catch {
      resolve(item);
    }
  });
}

export async function deleteTrainingExample(id: string): Promise<void> {
  const db = await openTrainingDb();
  if (!db) {
    writeFallbackExamples(readFallbackExamples().filter((e) => e.id !== id));
    return;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_EXAMPLES, 'readwrite');
      tx.objectStore(STORE_EXAMPLES).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function listLearnedCorrections(): LearnedCorrection[] {
  try {
    const raw = localStorage.getItem(LS_CORRECTIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as LearnedCorrection[]).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch {
    return [];
  }
}

function writeLearnedCorrections(list: LearnedCorrection[]): void {
  try {
    localStorage.setItem(LS_CORRECTIONS, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function addLearnedCorrections(
  items: Array<{ category: string; rule: string }>,
): LearnedCorrection[] {
  const current = listLearnedCorrections();
  const seen = new Set(current.map((c) => `${c.category.trim().toLowerCase()}::${c.rule.trim()}`));
  const added: LearnedCorrection[] = [];
  for (const it of items) {
    const cat = String(it.category || 'general').trim();
    const rule = String(it.rule || '').trim();
    if (!rule) continue;
    const key = `${cat.toLowerCase()}::${rule}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const entry: LearnedCorrection = {
      id: uid('corr'),
      createdAt: Date.now(),
      category: cat,
      rule,
    };
    current.unshift(entry);
    added.push(entry);
  }
  writeLearnedCorrections(current.slice(0, 120));
  return added;
}

export function deleteLearnedCorrection(id: string): void {
  writeLearnedCorrections(listLearnedCorrections().filter((c) => c.id !== id));
}

const AR_LABEL_MAP: Record<string, Record<string, string>> = {
  category: {
    jacket: 'جاكيت',
    coat: 'معطف',
    vest: 'جيليه',
    hoodie: 'هودي',
    tshirt: 'تيشيرت',
    shirt: 'قميص',
    dress: 'فستان',
    skirt: 'تنورة',
    pants: 'بنطال',
    abaya: 'عباية',
    other: 'قطعة أخرى',
  },
  neckline: {
    crew: 'دائرية',
    vneck: 'حرف V',
    boat: 'قارب',
    square: 'مربعة',
    sweetheart: 'قلب',
    off_shoulder: 'أوف شولدر',
    halter: 'هالتر',
    one_shoulder: 'كتف واحد',
    cowl: 'منسدلة',
  },
  collarType: {
    none: 'بدون ياقة',
    lapel: 'ريفير',
    shirt: 'ياقة قميص',
    stand: 'ياقة واقفة',
    hood: 'قبعة (هودي)',
    shawl: 'ياقة شال',
    peter_pan: 'بيتر بان',
    sailor: 'بحارة',
  },
  sleeveType: {
    twoPiece: 'كم جاكيت من قطعتين',
    setIn: 'كم طويل كلاسيكي',
    short: 'كم قصير',
    threequarter: 'كم ثلاث أرباع',
    sleeveless: 'بدون أكمام',
  },
  closure: {
    buttons: 'أزرار',
    zipper: 'سحاب',
    open: 'مفتوح بدون إغلاق',
    pullover: 'مغلق (بلوفر)',
  },
  skirtStyle: {
    aline: 'A-Line',
    pencil: 'ضيق (قلم)',
    flared: 'واسع (كلوش)',
    straight: 'مستقيم',
    mermaid: 'حورية البحر',
    circle: 'دائري كامل',
    pleated: 'بكسرات',
    gathered: 'مزموم / مكشكش',
  },
  backClosureType: {
    lacing: 'رباط كورسيه',
    invisible_zipper: 'سحاب مخفي',
    button_loops: 'أزرار وعراوي',
  },
};

function arVal(field: string, val: unknown): string {
  const s = String(val ?? '');
  return AR_LABEL_MAP[field]?.[s] || s;
}

export function diffPlanCorrections(
  orig: any,
  edited: any,
): Array<{ category: string; rule: string }> {
  if (!orig || !edited) return [];
  const cat = String(edited.category || orig.category || 'general');
  const out: Array<{ category: string; rule: string }> = [];

  const enumChecks: Array<[string, string]> = [
    ['category', 'نوع القطعة'],
    ['neckline', 'فتحة الرقبة'],
    ['collarType', 'نوع الياقة'],
    ['sleeveType', 'نوع الكم'],
    ['closure', 'نوع الإغلاق'],
    ['skirtStyle', 'قصة التنورة'],
    ['backClosureType', 'إغلاق الظهر'],
  ];

  for (const [key, labelAr] of enumChecks) {
    if (orig[key] !== edited[key] && edited[key] !== undefined) {
      out.push({
        category: cat,
        rule: `في هذا التصميم (${arVal('category', cat)}): ${labelAr} هي "${arVal(key, edited[key])}" وليس "${arVal(key, orig[key])}".`,
      });
    }
  }

  if (Boolean(orig.isCorsetGown) !== Boolean(edited.isCorsetGown)) {
    out.push({
      category: cat,
      rule: edited.isCorsetGown
        ? 'هذا التصميم هو فستان زفاف/سهرة بكورسيه (isCorsetGown=true).'
        : 'هذا التصميم ليس فستان كورسيه (isCorsetGown=false).',
    });
  }

  if (orig.corsetPanels !== edited.corsetPanels && edited.corsetPanels) {
    out.push({
      category: cat,
      rule: `عدد ألواح الكورسيه هو ${edited.corsetPanels} ألواح وليس ${orig.corsetPanels || 'غير محدد'}.`,
    });
  }

  const boolChecks: Array<[string, string]> = [
    ['hasBoningChannels', 'قنوات الدعامات (Boning)'],
    ['hasPrincessSeam', 'قصة البرنسيس'],
    ['hasChestPocket', 'جيب الصدر'],
    ['hasHipPocket', 'جيب الورك'],
    ['hasBelt', 'الحزام'],
    ['hasCuff', 'الأساور'],
    ['hasCape', 'الكاب'],
    ['hasPeplum', 'البيبلوم'],
  ];

  for (const [key, labelAr] of boolChecks) {
    if (Boolean(orig[key]) !== Boolean(edited[key])) {
      out.push({
        category: cat,
        rule: edited[key]
          ? `يجب تضمين ${labelAr} في هذا النوع من التصاميم.`
          : `لا تقم بإضافة ${labelAr} إذا لم يكن ظاهراً بوضوح في الصورة.`,
      });
    }
  }

  const origLayersLen = Array.isArray(orig.skirtLayers) ? orig.skirtLayers.length : 0;
  const editLayersLen = Array.isArray(edited.skirtLayers) ? edited.skirtLayers.length : 0;
  if (origLayersLen !== editLayersLen) {
    out.push({
      category: cat,
      rule: `عدد طبقات التنورة في هذا التصميم هو ${editLayersLen} طبقات وليس ${origLayersLen}.`,
    });
  }

  const origMotifs: any[] = Array.isArray(orig.motifs) ? orig.motifs : [];
  const editMotifs: any[] = Array.isArray(edited.motifs) ? edited.motifs : [];
  for (let i = 0; i < editMotifs.length; i++) {
    const om = origMotifs[i];
    const em = editMotifs[i];
    if (!om || !em) continue;
    const oEn = om.enabled !== false;
    const eEn = em.enabled !== false;
    if (oEn !== eEn) {
      const mName = em.nameAr || om.nameAr || 'زخرفة';
      out.push({
        category: cat,
        rule: eEn
          ? `يجب تفعيل الزخرفة "${mName}" في هذا التصميم.`
          : `لا تعتبر "${mName}" زخرفة منفصلة في هذا النوع من التصاميم.`,
      });
    }
  }

  return out;
}

export async function exportTrainingBackupJson(): Promise<string> {
  const examples = await listTrainingExamples();
  const corrections = listLearnedCorrections();
  return JSON.stringify(
    {
      version: 1,
      exportedAt: Date.now(),
      examples,
      corrections,
    },
    null,
    2,
  );
}

export async function importTrainingBackupJson(
  jsonText: string,
): Promise<{ examples: number; corrections: number }> {
  const parsed = JSON.parse(jsonText);
  const inExamples: TrainingExample[] = Array.isArray(parsed?.examples) ? parsed.examples : [];
  const inCorrections: Array<{ category: string; rule: string }> = Array.isArray(parsed?.corrections)
    ? parsed.corrections
    : [];

  let savedEx = 0;
  for (const ex of inExamples) {
    if (!ex || typeof ex !== 'object' || !ex.title) continue;
    await saveTrainingExample({
      id: ex.id || uid('ex'),
      createdAt: Number(ex.createdAt) || Date.now(),
      title: String(ex.title),
      category: String(ex.category || 'other'),
      imageDataUrl: String(ex.imageDataUrl || ''),
      markings: Array.isArray(ex.markings) ? ex.markings : [],
      summary: String(ex.summary || ''),
      notes: ex.notes ? String(ex.notes) : undefined,
    });
    savedEx++;
  }

  const addedCorr = addLearnedCorrections(
    inCorrections
      .filter((c) => c && typeof c.rule === 'string')
      .map((c) => ({ category: String(c.category || 'general'), rule: String(c.rule) })),
  );

  return { examples: savedEx, corrections: addedCorr.length };
}
