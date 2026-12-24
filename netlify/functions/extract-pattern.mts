import { GoogleGenAI } from '@google/genai';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

const PATTERN_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    garmentTitle: {
      type: 'string',
      description: 'Short, accurate tailor name for the garment in Arabic.',
    },
    category: {
      type: 'string',
      enum: ['jacket', 'coat', 'vest', 'hoodie', 'tshirt', 'shirt', 'dress', 'skirt', 'pants', 'abaya', 'other'],
    },
    baseGarment: {
      type: 'string',
      enum: ['tshirt', 'shirt', 'dress', 'skirt', 'pants', 'abaya'],
      description: 'Closest built-in parametric base garment for the sewing guide and fabric calculator.',
    },
    useTailoredDraft: {
      type: 'boolean',
      description: 'True for jacket, coat, vest, hoodie, other, or any garment with lapels, princess seams, two-piece sleeves, or custom panels that benefit from dedicated tailored 1:1 pattern pieces.',
    },
    fabric: {
      type: 'string',
      enum: ['woven', 'woven_stretch', 'jersey', 'rib_stretch'],
    },
    fit: {
      type: 'string',
      enum: ['slim', 'regular', 'oversized'],
    },
    closure: {
      type: 'string',
      enum: ['buttons', 'zipper', 'open', 'pullover'],
    },
    buttonCount: {
      type: 'integer',
      description: 'Number of front buttons (0 if none, up to 10).',
    },
    isDoubleBreasted: { type: 'boolean' },
    lengthCm: {
      type: 'number',
      description: 'Estimated finished garment length in cm calibrated to the user body measurements.',
    },
    easeBustCm: {
      type: 'number',
      description: 'Recommended total bust ease in cm (e.g. -2 to 28).',
    },
    easeWaistCm: {
      type: 'number',
      description: 'Recommended total waist ease in cm (e.g. -2 to 30).',
    },
    easeHipCm: {
      type: 'number',
      description: 'Recommended total hip ease in cm (e.g. 0 to 34).',
    },
    sleeveType: {
      type: 'string',
      enum: ['twoPiece', 'setIn', 'short', 'threequarter', 'sleeveless'],
    },
    collarType: {
      type: 'string',
      enum: ['none', 'lapel', 'shirt', 'stand', 'hood', 'shawl'],
    },
    lapelWidthCm: {
      type: 'number',
      description: 'Lapel width in cm when collarType is lapel or shawl (typically 6-10).',
    },
    neckline: {
      type: 'string',
      enum: ['crew', 'vneck', 'boat', 'square'],
    },
    necklineDepthCm: {
      type: 'number',
      description: 'Front neckline depth in cm from high shoulder point (e.g. 7-9 for crew, 16-24 for deep V-neck, 10-14 for square).',
    },
    backNeckDepthCm: {
      type: 'number',
      description: 'Back neckline depth in cm (e.g. 2.5 standard, 10-26 for open/low back).',
    },
    waistPosition: {
      type: 'string',
      enum: ['empire', 'high', 'natural', 'low'],
      description: 'Waistline height: empire (under bust), high, natural, or low/drop waist.',
    },
    gatherRatio: {
      type: 'number',
      description: 'Skirt/bodice gathering or pleat fullness multiplier (1.0 = flat/fitted, 1.4-2.2 = gathered/pleated/flared).',
    },
    slitLengthCm: {
      type: 'number',
      description: 'Hem slit or vent height in cm (0 if no slit, 15-48 if visible slit).',
    },
    bodiceStyle: {
      type: 'string',
      enum: ['standard', 'wrap', 'corset', 'draped'],
      description: 'Bodice construction: standard, wrap (overlapping V-front), corset (sculpted boned/multi-dart), or draped.',
    },
    sleeveStyleDetail: {
      type: 'string',
      enum: ['standard', 'puff', 'bell', 'raglan', 'flutter'],
      description: 'Specialized sleeve shape: standard, puff (gathered crown/hem), bell (flared wrist), raglan, or flutter.',
    },
    skirtTiers: {
      type: 'integer',
      description: 'Number of horizontal gathered tiers/flounces on the skirt (1 = single piece, 2-4 = multi-tiered).',
    },
    hasPrincessSeam: { type: 'boolean' },
    hasBackYoke: { type: 'boolean' },
    hasChestPocket: { type: 'boolean' },
    hasHipPocket: { type: 'boolean' },
    hasPocketFlap: { type: 'boolean' },
    hasCuff: { type: 'boolean' },
    hasHemBand: { type: 'boolean' },
    hasBelt: { type: 'boolean' },
    skirtStyle: {
      type: 'string',
      enum: ['aline', 'pencil', 'flared', 'straight'],
    },
    pantsFit: {
      type: 'string',
      enum: ['slim', 'straight', 'wide'],
    },
    detectedDetails: {
      type: 'array',
      items: { type: 'string' },
      description: '4 to 6 short visual construction traits spotted in the photo, in Arabic.',
    },
    constructionNotes: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 practical tailoring and sewing steps/tips specific to this photo, in Arabic.',
    },
    customPieces: {
      type: 'array',
      description: 'Populate for category "other" OR whenever ANY garment (dress, top, skirt, etc.) has visible extra detail pieces not in a plain block — such as shoulder tie straps/ribbons (أربطة الكتف), bows (فيونكة), ruffles/flounces (كشكشة), or sashes — with 1-5 clean closed polygon pieces in cm (e.g. a 6x65 cm tie strap rectangle [[0,0],[65,0],[65,6],[0,6]]).',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          cutQty: { type: 'integer' },
          onFold: { type: 'boolean' },
          points: {
            type: 'array',
            items: {
              type: 'array',
              items: { type: 'number' },
            },
          },
        },
        required: ['name', 'cutQty', 'onFold', 'points'],
      },
    },
  },
  required: [
    'garmentTitle',
    'category',
    'baseGarment',
    'useTailoredDraft',
    'fabric',
    'fit',
    'closure',
    'buttonCount',
    'isDoubleBreasted',
    'lengthCm',
    'easeBustCm',
    'easeWaistCm',
    'easeHipCm',
    'sleeveType',
    'collarType',
    'lapelWidthCm',
    'neckline',
    'hasPrincessSeam',
    'hasBackYoke',
    'hasChestPocket',
    'hasHipPocket',
    'hasPocketFlap',
    'hasCuff',
    'hasHemBand',
    'hasBelt',
    'skirtStyle',
    'pantsFit',
    'detectedDetails',
    'constructionNotes',
  ],
};

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeString(v: unknown, maxLen: number, fallback = ''): string {
  if (typeof v !== 'string') return fallback;
  return v.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen) || fallback;
}

function sanitizePlan(raw: any, m: Record<string, number>) {
  const categories = new Set(['jacket', 'coat', 'vest', 'hoodie', 'tshirt', 'shirt', 'dress', 'skirt', 'pants', 'abaya', 'other']);
  const baseGarments = new Set(['tshirt', 'shirt', 'dress', 'skirt', 'pants', 'abaya']);
  const fabrics = new Set(['woven', 'woven_stretch', 'jersey', 'rib_stretch']);
  const fits = new Set(['slim', 'regular', 'oversized']);
  const closures = new Set(['buttons', 'zipper', 'open', 'pullover']);
  const sleeveTypes = new Set(['twoPiece', 'setIn', 'short', 'threequarter', 'sleeveless']);
  const collarTypes = new Set(['none', 'lapel', 'shirt', 'stand', 'hood', 'shawl']);
  const necklines = new Set(['crew', 'vneck', 'boat', 'square']);
  const skirtStyles = new Set(['aline', 'pencil', 'flared', 'straight']);
  const pantsFits = new Set(['slim', 'straight', 'wide']);

  const category = categories.has(raw?.category) ? raw.category : 'jacket';
  const baseGarment = baseGarments.has(raw?.baseGarment)
    ? raw.baseGarment
    : category === 'jacket' || category === 'coat' || category === 'vest'
      ? 'shirt'
      : 'tshirt';
  const forceTailored = category === 'jacket' || category === 'coat' || category === 'vest' || category === 'hoodie' || category === 'other';

  const customPieces = Array.isArray(raw?.customPieces)
    ? raw.customPieces
        .slice(0, 8)
        .map((cp: any, i: number) => {
          const pts = Array.isArray(cp?.points)
            ? cp.points
                .slice(0, 60)
                .filter((p: any) => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
                .map((p: any) => [clampNum(p[0], -150, 150, 0), clampNum(p[1], -200, 200, 0)])
            : [];
          return {
            name: sanitizeString(cp?.name, 50, `قطعة ${i + 1}`),
            cutQty: Math.round(clampNum(cp?.cutQty, 1, 8, 2)),
            onFold: Boolean(cp?.onFold),
            points: pts,
          };
        })
        .filter((cp: any) => cp.points.length >= 3)
    : [];

  return {
    garmentTitle: sanitizeString(raw?.garmentTitle, 80, 'باترون مستخرج من الصورة'),
    category,
    baseGarment,
    useTailoredDraft: forceTailored || Boolean(raw?.useTailoredDraft),
    fabric: fabrics.has(raw?.fabric) ? raw.fabric : 'woven',
    fit: fits.has(raw?.fit) ? raw.fit : 'regular',
    closure: closures.has(raw?.closure) ? raw.closure : 'buttons',
    buttonCount: Math.round(clampNum(raw?.buttonCount, 0, 10, 0)),
    isDoubleBreasted: Boolean(raw?.isDoubleBreasted),
    lengthCm: clampNum(raw?.lengthCm, 35, 145, m.topLength || 64),
    easeBustCm: clampNum(raw?.easeBustCm, -4, 32, category === 'coat' ? 18 : category === 'jacket' ? 13 : 10),
    easeWaistCm: clampNum(raw?.easeWaistCm, -4, 34, category === 'coat' ? 18 : category === 'jacket' ? 12 : 10),
    easeHipCm: clampNum(raw?.easeHipCm, 0, 36, category === 'coat' ? 18 : category === 'jacket' ? 12 : 10),
    sleeveType: sleeveTypes.has(raw?.sleeveType) ? raw.sleeveType : category === 'vest' ? 'sleeveless' : 'twoPiece',
    collarType: collarTypes.has(raw?.collarType) ? raw.collarType : 'none',
    lapelWidthCm: clampNum(raw?.lapelWidthCm, 4, 13, 7.5),
    neckline: necklines.has(raw?.neckline) ? raw.neckline : 'crew',
    necklineDepthCm: clampNum(raw?.necklineDepthCm, 4, 32, raw?.neckline === 'vneck' ? 18 : raw?.neckline === 'square' ? 12 : 8.5),
    backNeckDepthCm: clampNum(raw?.backNeckDepthCm, 2, 30, 2.8),
    waistPosition: ['empire', 'high', 'natural', 'low'].includes(raw?.waistPosition) ? raw.waistPosition : 'natural',
    gatherRatio: clampNum(raw?.gatherRatio, 1.0, 2.4, 1.0),
    slitLengthCm: clampNum(raw?.slitLengthCm, 0, 55, 0),
    bodiceStyle: ['standard', 'wrap', 'corset', 'draped'].includes(raw?.bodiceStyle) ? raw.bodiceStyle : 'standard',
    sleeveStyleDetail: ['standard', 'puff', 'bell', 'raglan', 'flutter'].includes(raw?.sleeveStyleDetail) ? raw.sleeveStyleDetail : 'standard',
    skirtTiers: Math.round(clampNum(raw?.skirtTiers, 1, 4, 1)),
    hasPrincessSeam: Boolean(raw?.hasPrincessSeam),
    hasBackYoke: Boolean(raw?.hasBackYoke),
    hasChestPocket: Boolean(raw?.hasChestPocket),
    hasHipPocket: Boolean(raw?.hasHipPocket),
    hasPocketFlap: Boolean(raw?.hasPocketFlap),
    hasCuff: Boolean(raw?.hasCuff),
    hasHemBand: Boolean(raw?.hasHemBand),
    hasBelt: Boolean(raw?.hasBelt),
    skirtStyle: skirtStyles.has(raw?.skirtStyle) ? raw.skirtStyle : 'aline',
    pantsFit: pantsFits.has(raw?.pantsFit) ? raw.pantsFit : 'straight',
    detectedDetails: Array.isArray(raw?.detectedDetails)
      ? raw.detectedDetails.slice(0, 8).map((s: unknown) => sanitizeString(s, 70)).filter(Boolean)
      : [],
    constructionNotes: Array.isArray(raw?.constructionNotes)
      ? raw.constructionNotes.slice(0, 6).map((s: unknown) => sanitizeString(s, 220)).filter(Boolean)
      : [],
    customPieces,
  };
}

export default async (req: Request) => {
  try {
    const body = await req.json().catch(() => ({}));
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase().trim() : '';
    const rawB64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const userNotes = sanitizeString(body.notes, 300, '');

    if (!ALLOWED_MIMES.has(mimeType)) {
      return Response.json({ error: 'يرجى رفع صورة بصيغة JPG أو PNG أو WebP.' }, { status: 400 });
    }

    const cleanedB64 = rawB64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
    if (!cleanedB64 || !/^[A-Za-z0-9+/=]+$/.test(cleanedB64)) {
      return Response.json({ error: 'بيانات الصورة غير صالحة.' }, { status: 400 });
    }

    const approxBytes = Math.floor((cleanedB64.length * 3) / 4);
    if (approxBytes > MAX_IMAGE_BYTES) {
      return Response.json({ error: 'حجم الصورة كبير جداً (الحد الأقصى 6 ميجابايت).' }, { status: 413 });
    }

    const rawM = body.measurements && typeof body.measurements === 'object' ? body.measurements : {};
    const measurements: Record<string, number> = {
      bust: clampNum(rawM.bust, 48, 160, 94),
      waist: clampNum(rawM.waist, 44, 150, 76),
      hip: clampNum(rawM.hip, 50, 170, 100),
      shoulder: clampNum(rawM.shoulder, 20, 60, 41),
      backLength: clampNum(rawM.backLength, 20, 58, 42),
      topLength: clampNum(rawM.topLength, 30, 100, 64),
      sleeveLength: clampNum(rawM.sleeveLength, 15, 78, 60),
      skirtLength: clampNum(rawM.skirtLength, 22, 115, 60),
      dressLength: clampNum(rawM.dressLength, 42, 165, 102),
      inseam: clampNum(rawM.inseam, 28, 100, 78),
      rise: clampNum(rawM.rise, 15, 40, 26),
    };

    const backMimeType = typeof body.backMimeType === 'string' ? body.backMimeType.toLowerCase().trim() : '';
    const rawBackB64 = typeof body.backImageBase64 === 'string' ? body.backImageBase64.trim() : '';
    let cleanedBackB64 = '';
    if (rawBackB64 && ALLOWED_MIMES.has(backMimeType)) {
      const candidate = rawBackB64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
      if (candidate && /^[A-Za-z0-9+/=]+$/.test(candidate) && Math.floor((candidate.length * 3) / 4) <= MAX_IMAGE_BYTES) {
        cleanedBackB64 = candidate;
      }
    }

    const detailMimeType = typeof body.detailMimeType === 'string' ? body.detailMimeType.toLowerCase().trim() : '';
    const rawDetailB64 = typeof body.detailImageBase64 === 'string' ? body.detailImageBase64.trim() : '';
    let cleanedDetailB64 = '';
    if (rawDetailB64 && ALLOWED_MIMES.has(detailMimeType)) {
      const candidate = rawDetailB64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
      if (candidate && /^[A-Za-z0-9+/=]+$/.test(candidate) && Math.floor((candidate.length * 3) / 4) <= MAX_IMAGE_BYTES) {
        cleanedDetailB64 = candidate;
      }
    }

    const ai = new GoogleGenAI({});
    const primaryModel = (Netlify.env.get('GEMINI_MODEL') || 'gemini-3.1-pro-preview').trim();
    const fallbackModel = 'gemini-3.8-flash';

    const photoDesc =
      cleanedBackB64 && cleanedDetailB64
        ? 'You are given THREE photos of the SAME garment: Image 1 = FRONT view, Image 2 = BACK view, Image 3 = SIDE / DETAIL close-up. Combine ALL details from all three views.'
        : cleanedBackB64
          ? 'You are given TWO photos of the SAME garment: Image 1 = FRONT view and Image 2 = BACK view. Combine all front AND back construction details.'
          : cleanedDetailB64
            ? 'You are given TWO photos of the SAME garment: Image 1 = FRONT view and Image 2 = SIDE / DETAIL close-up. Combine all details from both views.'
            : '';

    const systemInstruction =
      `You are a master bespoke tailor and 2D sewing-pattern CAD drafter (Müller & Sohn / Burda standard). ` +
      `Inspect the ENTIRE garment photo(s) with extreme precision — including dark fabrics, subtle seams, darts, pleats, hoods, collars, trims, and closures. ` +
      (photoDesc ? `${photoDesc} ` : '') +
      `Check and report EVERY detail: ` +
      `1) Closure: visible or invisible zipper (front/back/side -> closure="zipper"), buttons & exact buttonCount & placket (closure="buttons"), open front, or pullover. ` +
      `2) Neckline & collar: crew, vneck, boat, square, lapel, shirt, stand, hood (set collarType="hood" whenever a hood is visible!), shawl. ` +
      `3) Straps, sleeves & cuffs: shoulder tie straps/ribbons, spaghetti straps, sleeveless, short, threequarter, setIn, twoPiece, cuffs, elastic. ` +
      `4) Waist & silhouette: belt/sash (hasBelt=true), princess seams, gathers/pleats, tiers/ruffles, slits, hem band, back yoke. ` +
      `5) Pockets: chest pockets (hasChestPocket), hip/side/patch pockets (hasHipPocket), pocket flaps (hasPocketFlap). ` +
      `6) customPieces: ALWAYS populate customPieces (up to 6 pieces in cm) for ANY extra visible pattern or trim pieces not in a plain base block — such as fur/shearling trim strips along seams or sleeves (شرائط الفرو على القصات والأكمام), collar latch/buckle tabs (لسان قفل الياقة), shoulder tie straps/ribbons (أربطة الكتف), bows (فيونكة), ruffles/tiers (كشكشة), neck/armhole facings (سجاف الرقبة), zipper facing (سجاف السحاب), or decorative sashes. ` +
      `Return ONLY valid JSON matching the requested schema. Write garmentTitle, detectedDetails (6 to 8 thorough Arabic bullet points covering every detail), constructionNotes (4 to 6 practical Arabic sewing steps including zipper/buttons/straps/belt/hood installation), and customPieces names in Arabic (العربية). ` +
      `For jackets, coats, blazers, vests, and hoodies, ALWAYS set useTailoredDraft=true. ` +
      `For dresses, skirts, pants, shirts, t-shirts, or abayas, set useTailoredDraft=false unless it has structured jacket lapels/princess panels.`;

    const promptText =
      `Analyze the garment photo(s) and extract its complete sewing-pattern construction blueprint without missing any detail.\n` +
      `User target body measurements (cm): bust=${measurements.bust}, waist=${measurements.waist}, hip=${measurements.hip}, shoulder=${measurements.shoulder}, backLength=${measurements.backLength}, topLength=${measurements.topLength}, sleeveLength=${measurements.sleeveLength}, dressLength=${measurements.dressLength}, skirtLength=${measurements.skirtLength}, inseam=${measurements.inseam}.\n` +
      (userNotes ? `Additional user tailoring note (HIGH PRIORITY — follow this strictly): ${userNotes}\n` : '') +
      `Return the structured JSON specification.\nJSON Schema:\n` +
      JSON.stringify(PATTERN_RESPONSE_SCHEMA);

    const contents: any[] = [
      {
        inlineData: {
          mimeType,
          data: cleanedB64,
        },
      },
    ];
    if (cleanedBackB64) {
      contents.push({
        inlineData: {
          mimeType: backMimeType,
          data: cleanedBackB64,
        },
      });
    }
    if (cleanedDetailB64) {
      contents.push({
        inlineData: {
          mimeType: detailMimeType,
          data: cleanedDetailB64,
        },
      });
    }
    contents.push(promptText);

    let response: any;
    try {
      response = await ai.models.generateContent({
        model: primaryModel,
        contents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
        },
      });
    } catch (primaryErr) {
      console.warn('[extract-pattern] primary model failed, falling back to flash:', primaryErr);
      response = await ai.models.generateContent({
        model: fallbackModel,
        contents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
        },
      });
    }

    let outText = (response.text || '').trim();
    if (!outText) {
      return Response.json(
        { error: 'لم يتمكن المحرك من استخراج بيانات الباترون من هذه الصورة. جرب صورة أوضح للقطعة.' },
        { status: 502 },
      );
    }

    let parsed = JSON.parse(outText);

    // Pass 2: Fast automatic self-verification against the photo(s)
    try {
      const auditContents: any[] = contents.slice(0, -1); // same photo(s)
      auditContents.push(
        `You are a senior master tailor auditing an extracted 2D sewing-pattern JSON against the original garment photo(s).\n` +
        `Check carefully for ANY missed or wrong detail: hood vs collar, zipper/buttons, neckline depth, waist height, gather ratio, wrap/corset bodice, puff/bell/flutter sleeves, skirt tiers, belt, pockets, shoulder straps, fur/shearling trim strips, or ruffles in customPieces.\n` +
        `If anything is missing or inaccurate, fix it. Return ONLY the complete, corrected JSON matching the exact same schema.\n` +
        `Draft JSON to audit:\n${JSON.stringify(parsed)}`,
      );
      const auditRes = await ai.models.generateContent({
        model: fallbackModel,
        contents: auditContents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
        },
      });
      const auditedText = (auditRes.text || '').trim();
      if (auditedText) {
        parsed = JSON.parse(auditedText);
      }
    } catch (auditErr) {
      console.warn('[extract-pattern] self-audit skipped, using Pass 1:', auditErr);
    }

    const plan = sanitizePlan(parsed, measurements);
    return Response.json({ plan });
  } catch (err: any) {
    const status = Number(err?.status || err?.statusCode) || 500;
    const msg = String(err?.message || 'Unexpected error');
    if (status === 403 || msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED')) {
      return Response.json(
        { error: 'مفتاح Gemini API غير صالح أو يفتقر للصلاحية. يرجى التحقق من GEMINI_API_KEY في Netlify.' },
        { status: 403 },
      );
    }
    if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
      return Response.json(
        { error: 'تم تجاوز حد الطلبات المؤقت. يرجى المحاولة بعد قليل.' },
        { status: 429 },
      );
    }
    console.error('[extract-pattern]', err);
    return Response.json(
      { error: 'حدث خطأ أثناء تحليل الصورة. يرجى المحاولة مرة أخرى.' },
      { status: 500 },
    );
  }
};

export const config = {
  path: '/api/extract-pattern',
  method: 'POST',
};
