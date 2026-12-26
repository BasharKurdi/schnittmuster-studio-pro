export interface RawCorrectionEntry {
  rule?: string;
  field?: string;
  category?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CorrectionRetrievalContext {
  inputMode?: 'photo' | 'sketch';
  detectedGroups?: string[];
  userNotes?: string;
  markingLabels?: string[];
  maxItems?: number;
}

export interface SelectedCorrectionsResult {
  selectedRules: string[];
  usedCorrectionsCount: number;
  usedCorrectionTopicsAr: string[];
}

const TOPIC_KEYWORDS: Array<{ topicAr: string; pattern: RegExp }> = [
  { topicAr: 'دانتيل / تول', pattern: /دانتيل|تول|شيفون|أورجانزا|شفاف|lace|tulle|chiffon/i },
  { topicAr: 'كورسيه', pattern: /كورسيه|عظام|دعامات|أربطة|corset|boning|lacing/i },
  { topicAr: 'ساتان / كريب', pattern: /ساتان|ميكادو|كريب|حرير|satin|crepe|silk/i },
  { topicAr: 'أكمام', pattern: /كم|أكمام|اكمام|sleeve/i },
  { topicAr: 'ياقة / رقبة', pattern: /ياقة|رقبة|collar|neck/i },
  { topicAr: 'سحاب / إغلاق', pattern: /سحاب|أزرار|ازرار|إغلاق|zipper|button|closure/i },
  { topicAr: 'بطانة', pattern: /بطانة|مبطن|مبطّن|lining/i },
  { topicAr: 'تنورة / ذيل', pattern: /تنورة|ذيل|شق|كلوش|حوريات|skirt|train|slit/i },
  { topicAr: 'مطاطية القماش', pattern: /مطاط|تمدد|جيرسي|stretch|jersey/i },
];

const GROUP_PATTERNS: Record<string, RegExp> = {
  dress: /فستان|سهرة|زفاف|عروس|كورسيه|تنورة|dress|gown|corset/i,
  outerwear: /جاكيت|معطف|بليزر|كاب|jacket|coat|blazer/i,
  top: /بلوزة|قميص|تيشيرت|صدر|كم|top|blouse|shirt/i,
  bottoms: /تنورة|بنطال|سروال|skirt|pants|trouser/i,
  abaya: /عباية|قفطان|جلابية|abaya|kaftan/i,
};

function detectTopicAr(text: string): string {
  for (const tk of TOPIC_KEYWORDS) {
    if (tk.pattern.test(text)) return tk.topicAr;
  }
  return 'قواعد عامة';
}

export function selectRelevantCorrections(
  rawCorrections: Array<string | RawCorrectionEntry>,
  ctx: CorrectionRetrievalContext = {},
): SelectedCorrectionsResult {
  const maxItems = Math.max(1, Math.min(5, ctx.maxItems ?? 5));
  if (!Array.isArray(rawCorrections) || rawCorrections.length === 0) {
    return { selectedRules: [], usedCorrectionsCount: 0, usedCorrectionTopicsAr: [] };
  }

  const hintText = [ctx.userNotes || '', ...(ctx.markingLabels || [])].join(' ').trim();
  const groups = Array.isArray(ctx.detectedGroups) ? ctx.detectedGroups : [];

  const candidates = rawCorrections
    .map((entry, idx) => {
      const rule = (typeof entry === 'string' ? entry : entry?.rule || '').trim().slice(0, 180);
      if (!rule) return null;
      const cat = typeof entry === 'object' && entry?.category ? String(entry.category).toLowerCase() : '';
      const ts =
        typeof entry === 'object' && (entry?.updatedAt || entry?.createdAt)
          ? Date.parse(String(entry.updatedAt || entry.createdAt)) || 0
          : idx;
      const topicAr = detectTopicAr(`${rule} ${cat}`);

      let score = 0;
      for (const g of groups) {
        if (cat && cat.includes(g)) score += 4;
        const gp = GROUP_PATTERNS[g];
        if (gp && gp.test(rule)) score += 3;
      }
      if (hintText) {
        for (const tk of TOPIC_KEYWORDS) {
          if (tk.pattern.test(hintText) && tk.pattern.test(rule)) {
            score += 5;
          }
        }
      }
      if (ctx.inputMode === 'sketch' && /خطوط|قصة|بنس|كورسيه|ياقة|كم/i.test(rule)) {
        score += 1;
      }

      return { rule, topicAr, score, ts, idx };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  // Deduplicate identical rules
  const unique: typeof candidates = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    if (!seen.has(c.rule)) {
      seen.add(c.rule);
      unique.push(c);
    }
  }

  // Sort by score desc, then recency desc
  unique.sort((a, b) => (b.score !== a.score ? b.score - a.score : b.ts - a.ts || b.idx - a.idx));

  // Pick up to maxItems while encouraging topic diversity (avoid 5 identical-topic rules)
  const picked: typeof unique = [];
  const topicCounts = new Map<string, number>();
  for (const c of unique) {
    if (picked.length >= maxItems) break;
    const count = topicCounts.get(c.topicAr) || 0;
    if (count >= 2 && unique.length > maxItems) continue;
    picked.push(c);
    topicCounts.set(c.topicAr, count + 1);
  }
  // Fill remaining slots if diversity filter skipped too many
  if (picked.length < maxItems) {
    for (const c of unique) {
      if (picked.length >= maxItems) break;
      if (!picked.includes(c)) picked.push(c);
    }
  }

  const selectedRules = picked.map((p) => p.rule);
  const usedCorrectionTopicsAr = Array.from(new Set(picked.map((p) => p.topicAr))).slice(0, 4);

  return {
    selectedRules,
    usedCorrectionsCount: selectedRules.length,
    usedCorrectionTopicsAr,
  };
}
