import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

function getAiClient() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const PATTERN_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    garmentTitle: {
      type: 'string',
      description: 'Short, accurate tailor name for the garment in the requested language (e.g. Taillierte Jeansjacke, Klassischer Blazer, Sommerkleid).',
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
      description: '4 to 6 short visual construction traits spotted in the photo, in the requested language.',
    },
    constructionNotes: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 practical tailoring and sewing steps/tips specific to this photo, in the requested language.',
    },
    customPieces: {
      type: 'array',
      description: 'Only populate when category is "other" (e.g., cape, apron, tote bag, poncho) with 1-4 simple clean closed polygon pieces in cm.',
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

function sanitizePlan(raw: any, lang: 'ar' | 'de', m: Record<string, number>) {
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
  const baseGarment = baseGarments.has(raw?.baseGarment) ? raw.baseGarment : (category === 'jacket' || category === 'coat' || category === 'vest' ? 'shirt' : 'tshirt');
  const forceTailored = category === 'jacket' || category === 'coat' || category === 'vest' || category === 'hoodie' || category === 'other';

  const customPieces = Array.isArray(raw?.customPieces)
    ? raw.customPieces.slice(0, 5).map((cp: any, i: number) => {
        const pts = Array.isArray(cp?.points)
          ? cp.points
              .slice(0, 40)
              .filter((p: any) => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
              .map((p: any) => [clampNum(p[0], -150, 150, 0), clampNum(p[1], -200, 200, 0)])
          : [];
        return {
          name: sanitizeString(cp?.name, 50, lang === 'ar' ? `قطعة ${i + 1}` : `Teil ${i + 1}`),
          cutQty: Math.round(clampNum(cp?.cutQty, 1, 4, 2)),
          onFold: Boolean(cp?.onFold),
          points: pts,
        };
      }).filter((cp: any) => cp.points.length >= 3)
    : [];

  return {
    garmentTitle: sanitizeString(raw?.garmentTitle, 80, lang === 'ar' ? 'باترون مستخرج من الصورة' : 'Aus Foto extrahierter Schnitt'),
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
    sleeveType: sleeveTypes.has(raw?.sleeveType) ? raw.sleeveType : (category === 'vest' ? 'sleeveless' : 'twoPiece'),
    collarType: collarTypes.has(raw?.collarType) ? raw.collarType : 'none',
    lapelWidthCm: clampNum(raw?.lapelWidthCm, 4, 13, 7.5),
    neckline: necklines.has(raw?.neckline) ? raw.neckline : 'crew',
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

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  app.post('/api/extract-pattern', async (req, res) => {
    try {
      const body = req.body || {};
      const lang: 'ar' | 'de' = body.lang === 'ar' ? 'ar' : 'de';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase().trim() : '';
      const rawB64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const userNotes = sanitizeString(body.notes, 300, '');

      if (!ALLOWED_MIMES.has(mimeType)) {
        res.status(400).json({
          error: lang === 'ar'
            ? 'يرجى رفع صورة بصيغة JPG أو PNG أو WebP.'
            : 'Bitte lade ein Bild im Format JPG, PNG oder WebP hoch.',
        });
        return;
      }

      const cleanedB64 = rawB64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
      if (!cleanedB64 || !/^[A-Za-z0-9+/=]+$/.test(cleanedB64)) {
        res.status(400).json({
          error: lang === 'ar' ? 'بيانات الصورة غير صالحة.' : 'Ungültige Bilddaten.',
        });
        return;
      }
      const approxBytes = Math.floor((cleanedB64.length * 3) / 4);
      if (approxBytes > MAX_IMAGE_BYTES) {
        res.status(413).json({
          error: lang === 'ar'
            ? 'حجم الصورة كبير جداً (الحد الأقصى 6 ميجابايت).'
            : 'Das Bild ist zu groß (maximal 6 MB).',
        });
        return;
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

      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: lang === 'ar'
            ? 'مفتاح Gemini API غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets.'
            : 'Der Gemini API-Schlüssel ist auf dem Server nicht konfiguriert. Bitte prüfe Settings > Secrets.',
        });
        return;
      }

      const langName = lang === 'ar' ? 'Arabic (العربية)' : 'German (Deutsch)';
      const systemInstruction =
        `You are a master bespoke tailor and 2D sewing-pattern CAD drafter (Müller & Sohn / Burda standard). ` +
        `Analyze the garment shown in the photo carefully and return ONLY valid JSON matching the requested schema. ` +
        `Write garmentTitle, detectedDetails, constructionNotes, and any customPieces names in ${langName}. ` +
        `Be accurate about whether it is a jacket, coat, vest, hoodie, shirt, dress, skirt, pants, tshirt, abaya, or other garment. ` +
        `For jackets, coats, blazers, vests, and hoodies, ALWAYS set useTailoredDraft=true and accurately identify closure type, lapel/collar style, princess seams, back yoke, chest/hip pockets, flaps, cuffs, hem band, sleeve construction (twoPiece for structured jackets/blazers/coats, setIn for casual jackets/hoodies), and realistic tailoring ease in cm calibrated to the user's measurements. ` +
        `For standard t-shirts, shirts, dresses, skirts, pants, or abayas with no specialized jacket lapels/princess panels, set useTailoredDraft=false unless special tailored panels are clearly visible.`;

      const promptText =
        `Analyze this garment photo and extract its complete sewing-pattern construction blueprint.\n` +
        `User target body measurements (cm): bust=${measurements.bust}, waist=${measurements.waist}, hip=${measurements.hip}, shoulder=${measurements.shoulder}, backLength=${measurements.backLength}, topLength=${measurements.topLength}, sleeveLength=${measurements.sleeveLength}, dressLength=${measurements.dressLength}, skirtLength=${measurements.skirtLength}, inseam=${measurements.inseam}.\n` +
        (userNotes ? `Additional user tailoring note: ${userNotes}\n` : '') +
        `Return the structured JSON specification.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanedB64,
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: PATTERN_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const outText = (interaction.output_text || '').trim();
      if (!outText) {
        res.status(502).json({
          error: lang === 'ar'
            ? 'لم يتمكن المحرك من استخراج بيانات الباترون من هذه الصورة. جرب صورة أوضح للقطعة.'
            : 'Aus diesem Foto konnten keine Schnittdaten extrahiert werden. Bitte versuche ein klareres Foto.',
        });
        return;
      }

      const parsed = JSON.parse(outText);
      const plan = sanitizePlan(parsed, lang, measurements);
      res.json({ plan });
    } catch (err: any) {
      const status = Number(err?.status || err?.statusCode) || 500;
      const msg = String(err?.message || 'Unexpected error');
      const lang: 'ar' | 'de' = req.body?.lang === 'ar' ? 'ar' : 'de';
      if (status === 403 || msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED')) {
        res.status(403).json({
          error: lang === 'ar'
            ? 'مفتاح Gemini API غير صالح أو يفتقر للصلاحية. يرجى التحقق من Settings > Secrets.'
            : 'Der Gemini API-Schlüssel ist ungültig oder hat keine Berechtigung. Bitte prüfe Settings > Secrets.',
        });
        return;
      }
      if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: lang === 'ar'
            ? 'تم تجاوز حد الطلبات المؤقت. يرجى المحاولة بعد قليل.'
            : 'Das temporäre Anfrage-Limit wurde erreicht. Bitte versuche es in Kürze erneut.',
        });
        return;
      }
      console.error('[extract-pattern]', err);
      res.status(500).json({
        error: lang === 'ar'
          ? 'حدث خطأ أثناء تحليل الصورة. يرجى المحاولة مرة أخرى.'
          : 'Bei der Bildanalyse ist ein Fehler aufgetreten. Bitte versuche es erneut.',
      });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) res.sendFile(indexFile);
      else res.status(404).send('Build output not found.');
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Schnittmuster-Studio Pro listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
