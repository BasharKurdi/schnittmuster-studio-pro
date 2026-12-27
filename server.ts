import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { ALL_SHAPE_IDS, getShapeIdsForGarment, type ShapeGroupKey } from './src/studio/shapeLibrary.ts';

const VALID_SHAPE_ID_SET = new Set(ALL_SHAPE_IDS);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_TRAINING_IMAGE_BYTES = Math.floor(1.5 * 1024 * 1024);

import { validateAndNormalizeAnalysis } from './src/utils/analysisQualityCheck.ts';
import { sanitizeComposePlan } from './src/utils/aiPatternComposer.ts';
import { selectRelevantCorrections } from './src/utils/correctionRetrieval.ts';

const TAILORING_RECOGNITION_RULES = [
  'TAILORING RECOGNITION RULES (STRICT):',
  '- Role Separation: You ONLY inspect visible garment construction from the photo(s) for a parametric 2D CAD engine. NEVER invent body measurements or raw pattern coordinates.',
  '- Official 14 PatternSlot Keys & Arabic Labels ONLY (NEVER output Latin/fantasy names like "sader", "kim 1", "kim 2"): collar="ياقة", neckline="فتحة الرقبة", bodice="صدر", corset="كورسيه", sleeve_right="كم أيمن", sleeve_left="كم أيسر", skirt="تنورة", waistband="خصر / حزام", train="ذيل / حافة", pocket="جيب", closure_strip="أزرار / سحاب", detail="وردة / زخرفة", pleat_zone="كسرة / زم", slit="فتحة / شق". Distinguish structured/fitted evening or bridal upper bodies -> corset ("كورسيه") vs smooth classic upper bodies -> bodice ("صدر").',
  '- Fabric, Lace & Stretch Rule (stretchPercent): Identify visible outer fabrics realistically (دانتيل/lace, تول/tulle, أورجانزا/organza, شيفون/chiffon, ساتان/satin, كريب/crepe, مخمل/velvet, حرير/silk, قطن/cotton, كتان/linen). NEVER default to "cotton" when lace, tulle, satin, or evening fabric is clearly visible. Set constructionHints.isSheerOrLace=true when lace, tulle, mesh, organza, or sheer sleeves/overlays are visible. Non-stretch woven fabrics MUST have stretchPercent = 0 to 5 (default 0). Elastic/knit fabrics (jersey, rib knit, lycra, scuba) MUST have stretchPercent = 15 to 45.',
  '- Optional Construction Hints (constructionHints): Provide includeDarts, includeBoning (true for corset/structured evening gowns), corsetPanels (2|3|4 per half ONLY when corset), includeLining (true for lace/tulle/evening gowns), fabricNameAr, isSheerOrLace, and suggestedClosure (never suggest pullover for tight corsets; mark unseen back closure as uncertain).',
  '- Honesty & Clarifying Questions: Provide confidence ("high"|"medium"|"low") for overall, fabric, closure, construction. Populate clarifyingQuestionsAr with at most 4 short Arabic questions ONLY for genuinely unseen or unclear points (e.g. unseen back closure, sheer vs lined sleeves, slit/train length, fabric stretch/weight). Leave empty if everything is clearly visible. Also populate suggestedSlots with the detected official PatternSlot keys.',
  '- Jackets / Coats / Blazers / Vests / Hoodies: ALWAYS set useTailoredDraft=true; check single vs double-breasted overlap, collar/hood, princess seams, back yoke, two-piece vs set-in sleeves, welt/flap/chest/hip/kangaroo pockets, hem band, and belt.',
  '- Bridal / Evening Corset Gowns: set isCorsetGown=true, bodiceStyle="corset", corsetPanels (6/8/10), hasBoningChannels=true, backClosureType, backTrainCm, and populate skirtLayers (lining, tulle, main, lace_overlay) with accurate styles.',
  '- Abayas / Kaftans: set category="abaya", abayaStyle, check open vs closed front, kimono/batwing/bell/classic sleeves, and tie belt.',
  '- Pants / Skirts: detect waistPosition, waistbandWidthCm, shapingType, pleatCount & pleatDepthCm, slitLengthCm & slitPosition, and accurate skirtStyle or pantsStyle.',
  '- Collars & Necklines: measure necklineDepthCm, necklineWidthCm, backNeckDepthCm, strapWidthCm (when sleeveless/strapped), and lapelWidthCm; never confuse sweetheart/square/boat/vneck/off_shoulder/halter/cowl.',
  '- Motifs / Prints / 3D Flowers: distinguish flat prints or allover_pattern (needsTemplate=false) from sewn 3D fabric elements like flower_3d, applique, patch, or lace_trim (needsTemplate=true), with accurate targetPiece, layoutType, offsets, and cm dimensions.',
  '- Unseen Back View Honesty: When ONLY the front photo is provided (no back photo), still estimate sensible back values (closure, backClosureType, backNeckDepthCm, backTrainCm), but honestly state in Arabic inside constructionNotes and/or detectedDetails that the back was estimated (e.g. "الظهر غير ظاهر في الصورة — تم تقدير الإغلاق الخلفي") instead of claiming it was directly seen.',
].join('\n');

function getAiClient() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const FREE_MODEL_FALLBACK_CHAIN = [
  'gemini-helium',
  'gemini-3.8-flash',
  'gemini-2.5-flash',
  'gemini-3.5-flash-lite',
];

function getModelFallbackChain(primaryModel: string): string[] {
  return Array.from(
    new Set([primaryModel, ...FREE_MODEL_FALLBACK_CHAIN].map((m) => m.trim()).filter(Boolean)),
  );
}

function isRetryableModelError(err: any): boolean {
  const status = Number(err?.status || err?.statusCode || 0);
  const msg = String(err?.message || '').toUpperCase();
  return (
    status === 429 ||
    status === 404 ||
    status === 503 ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('QUOTA') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('OVERLOADED') ||
    msg.includes('UNAVAILABLE')
  );
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  primaryModel: string,
  params: { contents: any; config?: any },
  onModelSelected?: (usedModel: string) => void,
) {
  const chain = getModelFallbackChain(primaryModel);
  let lastErr: any = null;
  for (let i = 0; i < chain.length; i++) {
    const candidate = chain[i];
    try {
      const res = await ai.models.generateContent({
        model: candidate,
        contents: params.contents,
        ...(params.config ? { config: params.config } : {}),
      });
      if (onModelSelected) onModelSelected(candidate);
      return res;
    } catch (err: any) {
      lastErr = err;
      if (i < chain.length - 1 && isRetryableModelError(err)) {
        console.warn(`[gemini-fallback] ${candidate} failed (${err?.status || err?.message || 'error'}), trying ${chain[i + 1]}`);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

const DRIVE_CACHE_TTL_MS = 30_000;
let driveListCache: { ts: number; items: any[] } | null = null;
let driveCorrectionsCache: { ts: number; corrections: any[] } | null = null;

function isDriveBridgeConfigured(): boolean {
  return Boolean((process.env.DRIVE_BRIDGE_URL || '').trim() && (process.env.DRIVE_BRIDGE_SECRET || '').trim());
}

function invalidateDriveListCache() {
  driveListCache = null;
}

function invalidateDriveCorrectionsCache() {
  driveCorrectionsCache = null;
}

async function callDriveBridge(action: string, payload: Record<string, any> = {}): Promise<any> {
  const url = (process.env.DRIVE_BRIDGE_URL || '').trim();
  const secret = (process.env.DRIVE_BRIDGE_SECRET || '').trim();
  if (!url || !secret) {
    return { ok: false, configured: false, error: 'DRIVE_BRIDGE_URL أو DRIVE_BRIDGE_SECRET غير مُعد.' };
  }
  const resp = await fetch(url, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ secret, action, ...payload }),
  });
  const rawText = await resp.text();
  let data: any = null;
  try {
    data = JSON.parse(rawText);
  } catch {
    const snippet = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
    return {
      ok: false,
      configured: true,
      error: `Drive Bridge returned non-JSON (HTTP ${resp.status}): ${snippet || 'empty response'}`,
    };
  }
  if (!resp.ok || data?.ok !== true) {
    return {
      ok: false,
      configured: true,
      error: data?.error || `Drive Bridge error (HTTP ${resp.status})`,
    };
  }
  return { configured: true, ...data };
}

async function getDriveListCached(): Promise<{ configured: boolean; items: any[] }> {
  if (!isDriveBridgeConfigured()) return { configured: false, items: [] };
  if (driveListCache && Date.now() - driveListCache.ts < DRIVE_CACHE_TTL_MS) {
    return { configured: true, items: driveListCache.items };
  }
  const res = await callDriveBridge('list');
  const items = Array.isArray(res?.items) ? res.items : [];
  driveListCache = { ts: Date.now(), items };
  return { configured: true, items };
}

async function getDriveCorrectionsCached(): Promise<{ configured: boolean; corrections: any[] }> {
  if (!isDriveBridgeConfigured()) return { configured: false, corrections: [] };
  if (driveCorrectionsCache && Date.now() - driveCorrectionsCache.ts < DRIVE_CACHE_TTL_MS) {
    return { configured: true, corrections: driveCorrectionsCache.corrections };
  }
  const res = await callDriveBridge('get_corrections');
  const corrections = Array.isArray(res?.corrections) ? res.corrections : [];
  driveCorrectionsCache = { ts: Date.now(), corrections };
  return { configured: true, corrections };
}

function categoryMatchesGroups(category: string, groups: ShapeGroupKey[]): boolean {
  if (!groups.length) return true;
  const c = String(category || '').toLowerCase();
  const map: Partial<Record<ShapeGroupKey, string[]>> = {
    outerwear: ['jacket', 'coat', 'blazer', 'vest', 'hoodie'],
    dress: ['dress', 'gown', 'bridal'],
    top: ['tshirt', 'shirt', 'blouse', 'top'],
    bottoms: ['pants', 'skirt', 'trousers'],
    abaya: ['abaya', 'kaftan', 'bisht'],
  };
  return groups.some((g) => (map[g] || []).includes(c));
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
    fabricSpecific: {
      type: 'string',
      description: 'Specific fabric type spotted (e.g. denim, satin, wool, chiffon, jersey, cotton, linen, leather, tulle, lace).',
    },
    stretchPercent: {
      type: 'number',
      description: 'Estimated horizontal fabric stretch percentage (0 to 50).',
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
      enum: ['none', 'lapel', 'shirt', 'stand', 'hood', 'shawl', 'peter_pan', 'sailor'],
    },
    lapelWidthCm: {
      type: 'number',
      description: 'Lapel width in cm when collarType is lapel or shawl (typically 6-10).',
    },
    neckline: {
      type: 'string',
      enum: ['crew', 'vneck', 'boat', 'square', 'sweetheart', 'off_shoulder', 'halter', 'one_shoulder', 'cowl'],
    },
    necklineDepthCm: { type: 'number' },
    necklineWidthCm: { type: 'number', description: 'Total neckline opening width in cm (10 to 32).' },
    backNeckDepthCm: { type: 'number' },
    strapWidthCm: { type: 'number', description: 'Shoulder strap width in cm if sleeveless/strapped (1 to 10).' },
    waistbandWidthCm: { type: 'number', description: 'Finished waistband height/width in cm (2 to 12).' },
    waistPosition: { type: 'string', enum: ['empire', 'high', 'natural', 'low'] },
    gatherRatio: { type: 'number' },
    shapingType: { type: 'string', enum: ['darts', 'pleats', 'gathers', 'none'] },
    pleatCount: { type: 'integer', description: 'Number of pleats on front/skirt/pants (0 to 12).' },
    pleatDepthCm: { type: 'number', description: 'Depth of each pleat in cm (0 to 8).' },
    slitLengthCm: { type: 'number' },
    slitPosition: { type: 'string', enum: ['back', 'side', 'front'] },
    backTrainCm: { type: 'number' },
    hasPrincessSeam: { type: 'boolean' },
    hasBackYoke: { type: 'boolean' },
    hasUpperYoke: { type: 'boolean' },
    hasPeplum: { type: 'boolean' },
    hasBowTie: { type: 'boolean' },
    hasRuffleCollar: { type: 'boolean' },
    hasCape: { type: 'boolean' },
    hasOversizedBow: { type: 'boolean' },
    hasFlaredCuff: { type: 'boolean' },
    hasCorsetLacing: { type: 'boolean' },
    hasKangarooPocket: { type: 'boolean' },
    hasWeltPocket: { type: 'boolean' },
    hasBeltLoops: { type: 'boolean' },
    hasBib: { type: 'boolean' },
    hasChestPocket: { type: 'boolean' },
    hasHipPocket: { type: 'boolean' },
    hasPocketFlap: { type: 'boolean' },
    hasCuff: { type: 'boolean' },
    hasHemBand: { type: 'boolean' },
    hasBelt: { type: 'boolean' },
    skirtStyle: {
      type: 'string',
      enum: ['aline', 'pencil', 'flared', 'straight', 'mermaid', 'circle', 'pleated', 'gathered'],
    },
    bodiceStyle: { type: 'string', enum: ['standard', 'wrap', 'corset', 'draped'] },
    sleeveStyleDetail: { type: 'string', enum: ['standard', 'puff', 'bell', 'raglan', 'flutter', 'batwing', 'bishop', 'tulip'] },
    skirtTiers: { type: 'integer' },
    pantsFit: {
      type: 'string',
      enum: ['slim', 'straight', 'wide'],
    },
    pantsStyle: { type: 'string', enum: ['standard', 'palazzo', 'culotte', 'cargo', 'pleated_pants', 'jogger'] },
    abayaStyle: { type: 'string', enum: ['standard', 'bisht', 'cloche', 'kaftan'] },
    jacketStyle: { type: 'string', enum: ['standard', 'trench', 'bomber', 'blazer', 'cape'] },
    shapeIds: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 10 exact matching shape IDs from the 600-shape CAD library.',
    },
    isCorsetGown: { type: 'boolean', description: 'True for bridal/wedding gowns or structured evening corset dresses.' },
    corsetPanels: { type: 'integer', description: 'Total bodice corset panels around body: 6, 8, or 10.' },
    hasBoningChannels: { type: 'boolean', description: 'True when boning channels are needed along corset seams.' },
    backClosureType: { type: 'string', enum: ['lacing', 'invisible_zipper', 'button_loops'] },
    skirtLayers: {
      type: 'array',
      description: 'Detected skirt layers for bridal/evening gowns (lining, tulle, main, lace_overlay).',
      items: {
        type: 'object',
        properties: {
          role: { type: 'string', enum: ['lining', 'tulle', 'main', 'lace_overlay'] },
          style: { type: 'string', enum: ['aline', 'circle', 'mermaid', 'gathered'] },
          fabricType: { type: 'string' },
          hasTrain: { type: 'boolean' },
        },
        required: ['role', 'style', 'fabricType', 'hasTrain'],
      },
    },
    motifs: {
      type: 'array',
      description: 'Detected prints, 3D flowers, embroidery, lace borders, patches, or allover fabric patterns.',
      items: {
        type: 'object',
        properties: {
          nameAr: { type: 'string' },
          kind: { type: 'string', enum: ['print', 'applique', 'embroidery', 'flower_3d', 'lace_trim', 'patch', 'beading'] },
          layoutType: { type: 'string', enum: ['single', 'mirrored_pair', 'border_edge', 'allover_pattern'] },
          targetPiece: { type: 'string', enum: ['front', 'back', 'sleeve', 'skirt', 'collar'] },
          offsetTopCm: { type: 'number' },
          offsetCenterCm: { type: 'number' },
          widthCm: { type: 'number' },
          heightCm: { type: 'number' },
          needsTemplate: { type: 'boolean' },
        },
        required: ['nameAr', 'kind', 'layoutType', 'targetPiece', 'offsetTopCm', 'offsetCenterCm', 'widthCm', 'heightCm', 'needsTemplate'],
      },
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
      description: 'Optional: at most 3 small flat decorative/trim pieces under 35 cm ONLY (e.g. bow, belt loop, small applique). NEVER output main garment blocks (sleeves, bodice, front, back, skirt, pants, jacket, dress) here; leave empty [] for standard garments.',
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
    multiPartSummary: {
      type: 'string',
      description: 'Optional short Arabic summary of multi-view / multi-part / multi-layer garment structure.',
    },
    detectedViews: {
      type: 'array',
      description: 'Optional list of detected views (front, back, side, detail) with Arabic description and optional bounding box percentages.',
      items: {
        type: 'object',
        properties: {
          view: { type: 'string', enum: ['front', 'back', 'side', 'detail'] },
          descriptionAr: { type: 'string' },
          xPct: { type: 'number' },
          yPct: { type: 'number' },
          wPct: { type: 'number' },
          hPct: { type: 'number' },
        },
        required: ['view', 'descriptionAr'],
      },
    },
    detectedComponents: {
      type: 'array',
      description: 'Optional list of additional secondary garment components (isPrimary=false, e.g. detachable cape, overskirt, bolero, jacket, separate top).',
      items: {
        type: 'object',
        properties: {
          nameAr: { type: 'string' },
          category: { type: 'string' },
          isRemovable: { type: 'boolean' },
          fabricSpecific: { type: 'string' },
          stretchPercent: { type: 'number' },
          fit: { type: 'string' },
          lengthCm: { type: 'number' },
          notesAr: { type: 'string' },
          needsSeparatePattern: { type: 'boolean' },
          suggestedShapeIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['nameAr', 'category', 'isRemovable', 'needsSeparatePattern'],
      },
    },
    confidence: {
      type: 'object',
      description: 'Optional confidence rating (high|medium|low) for overall, fabric, closure, construction.',
      properties: {
        overall: { type: 'string', enum: ['high', 'medium', 'low'] },
        fabric: { type: 'string', enum: ['high', 'medium', 'low'] },
        closure: { type: 'string', enum: ['high', 'medium', 'low'] },
        construction: { type: 'string', enum: ['high', 'medium', 'low'] },
      },
    },
    clarifyingQuestionsAr: {
      type: 'array',
      items: { type: 'string' },
      description: 'At most 4 short Arabic questions ONLY for genuinely unseen or unclear details.',
    },
    constructionHints: {
      type: 'object',
      description: 'Optional construction hints for CAD prefill.',
      properties: {
        includeDarts: { type: 'boolean' },
        includeBoning: { type: 'boolean' },
        corsetPanels: { type: 'integer' },
        includeLining: { type: 'boolean' },
        isSheerOrLace: { type: 'boolean' },
        fabricNameAr: { type: 'string' },
        suggestedClosure: { type: 'string' },
      },
    },
    suggestedSlots: {
      type: 'array',
      description: 'Optional list of detected official PatternSlot keys with short Arabic reason.',
      items: {
        type: 'object',
        properties: {
          slot: {
            type: 'string',
            enum: [
              'collar', 'neckline', 'bodice', 'corset', 'sleeve_right', 'sleeve_left',
              'skirt', 'waistband', 'train', 'pocket', 'closure_strip', 'detail', 'pleat_zone', 'slit',
            ],
          },
          reasonAr: { type: 'string' },
        },
        required: ['slot'],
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

const PRECHECK_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    hasGarment: { type: 'boolean' },
    reasonAr: { type: 'string' },
    groups: {
      type: 'array',
      items: { type: 'string', enum: ['outerwear', 'dress', 'top', 'bottoms', 'abaya'] },
    },
    isMultiView: { type: 'boolean' },
    views: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          view: { type: 'string', enum: ['front', 'back', 'side', 'detail'] },
          descriptionAr: { type: 'string' },
          xPct: { type: 'number' },
          yPct: { type: 'number' },
          wPct: { type: 'number' },
          hPct: { type: 'number' },
        },
        required: ['view', 'descriptionAr'],
      },
    },
    garmentParts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          nameAr: { type: 'string' },
          category: { type: 'string' },
          isPrimary: { type: 'boolean' },
          isRemovable: { type: 'boolean' },
        },
        required: ['nameAr', 'category', 'isPrimary', 'isRemovable'],
      },
    },
    layerBreakdown: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          role: { type: 'string', enum: ['lining', 'tulle', 'main', 'lace_overlay', 'peplum', 'overskirt'] },
          nameAr: { type: 'string' },
          area: { type: 'string', enum: ['bodice', 'skirt', 'sleeve', 'cape', 'full'] },
        },
        required: ['role', 'nameAr', 'area'],
      },
    },
    multiPartSummary: { type: 'string' },
  },
  required: ['hasGarment', 'groups', 'isMultiView'],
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

const MAIN_BLOCK_CUSTOM_RE =
  /(sleeve|كم|أكمام|ärmel|aermel|bodice|كورساج|صدر|ظهر|أمام|خلف|front|back|vorder|rück|rueck|skirt|تنورة|rock|pants|trouser|بنطلون|hose|dress|فستان|kleid|jacket|جاكيت|coat|معطف|blazer)/i;

function normalizeExtractedPlan(
  raw: any,
  opts: {
    lang: 'ar' | 'de';
    measurements: Record<string, number>;
    hasBackPhoto: boolean;
    preScan?: {
      views?: Array<{ view: 'front' | 'back' | 'side' | 'detail'; descriptionAr: string; xPct?: number; yPct?: number; wPct?: number; hPct?: number }>;
      multiPartSummary?: string;
    } | null;
  },
) {
  const { lang, measurements: m, hasBackPhoto, preScan } = opts;
  const warnings: string[] = [];

  const pickEnum = <T extends string>(val: unknown, allowed: readonly T[], fallback: T, labelAr?: string): T => {
    if (typeof val === 'string' && (allowed as readonly string[]).includes(val)) return val as T;
    if (labelAr && val !== undefined && val !== null && String(val).trim() !== '') {
      warnings.push(`تم تعديل "${labelAr}" (${String(val)}) إلى القيمة القياسية (${fallback}).`);
    }
    return fallback;
  };

  const category = pickEnum(
    raw?.category,
    ['jacket', 'coat', 'vest', 'hoodie', 'tshirt', 'shirt', 'dress', 'skirt', 'pants', 'abaya', 'other'] as const,
    'jacket',
  );
  const baseGarmentFallback =
    category === 'jacket' || category === 'coat' || category === 'vest'
      ? 'shirt'
      : category === 'dress' || category === 'skirt' || category === 'pants' || category === 'abaya' || category === 'shirt'
        ? category
        : 'tshirt';
  const baseGarment = pickEnum(
    raw?.baseGarment,
    ['tshirt', 'shirt', 'dress', 'skirt', 'pants', 'abaya'] as const,
    baseGarmentFallback,
  );
  const forceTailored =
    category === 'jacket' || category === 'coat' || category === 'vest' || category === 'hoodie' || category === 'other';

  const fabric = pickEnum(raw?.fabric, ['woven', 'woven_stretch', 'jersey', 'rib_stretch'] as const, 'woven');
  const fit = pickEnum(raw?.fit, ['slim', 'regular', 'oversized'] as const, 'regular');
  const closure = pickEnum(raw?.closure, ['buttons', 'zipper', 'open', 'pullover'] as const, 'buttons');
  const sleeveType = pickEnum(
    raw?.sleeveType,
    ['twoPiece', 'setIn', 'short', 'threequarter', 'sleeveless'] as const,
    category === 'vest' ? 'sleeveless' : 'twoPiece',
  );
  const collarType = pickEnum(
    raw?.collarType,
    ['none', 'lapel', 'shirt', 'stand', 'hood', 'shawl', 'peter_pan', 'sailor'] as const,
    'none',
    'الياقة',
  );
  const neckline = pickEnum(
    raw?.neckline,
    ['crew', 'vneck', 'boat', 'square', 'sweetheart', 'off_shoulder', 'halter', 'one_shoulder', 'cowl'] as const,
    'crew',
    'فتحة الرقبة',
  );
  const skirtStyle = pickEnum(
    raw?.skirtStyle,
    ['aline', 'pencil', 'flared', 'straight', 'mermaid', 'circle', 'pleated', 'gathered'] as const,
    'aline',
    'قصة التنورة',
  );
  const pantsFit = pickEnum(raw?.pantsFit, ['slim', 'straight', 'wide'] as const, 'straight');
  const pantsStyle = pickEnum(
    raw?.pantsStyle,
    ['standard', 'palazzo', 'culotte', 'cargo', 'pleated_pants', 'jogger'] as const,
    'standard',
    'قصة البنطال',
  );
  const abayaStyle = pickEnum(
    raw?.abayaStyle,
    ['standard', 'bisht', 'cloche', 'kaftan'] as const,
    'standard',
    'قصة العباية',
  );
  const jacketStyle = pickEnum(
    raw?.jacketStyle,
    ['standard', 'trench', 'bomber', 'blazer', 'cape'] as const,
    'standard',
    'قصة الجاكيت',
  );
  const waistPosition = pickEnum(raw?.waistPosition, ['empire', 'high', 'natural', 'low'] as const, 'natural', 'موضع الخصر');
  const shapingType = pickEnum(raw?.shapingType, ['darts', 'pleats', 'gathers', 'none'] as const, 'darts', 'تشكيل الخصر');
  const slitPosition = pickEnum(raw?.slitPosition, ['back', 'side', 'front'] as const, 'back', 'موضع الفتحة');
  const bodiceStyle = pickEnum(raw?.bodiceStyle, ['standard', 'wrap', 'corset', 'draped'] as const, 'standard', 'قصة الصدر');
  const sleeveStyleDetail = pickEnum(
    raw?.sleeveStyleDetail,
    ['standard', 'puff', 'bell', 'raglan', 'flutter', 'batwing', 'bishop', 'tulip'] as const,
    'standard',
    'تفصيل الكم',
  );
  const backClosureType = pickEnum(
    raw?.backClosureType,
    ['lacing', 'invisible_zipper', 'button_loops'] as const,
    raw?.hasCorsetLacing ? 'lacing' : 'invisible_zipper',
    'إغلاق الظهر',
  );

  // Max 3 small flat trim pieces (< 35 cm), strictly never main garment blocks
  const customPieces = Array.isArray(raw?.customPieces)
    ? raw.customPieces
        .map((cp: any, i: number) => {
          const name = sanitizeString(cp?.name, 50, lang === 'ar' ? `تفصيل ${i + 1}` : `Detail ${i + 1}`);
          if (MAIN_BLOCK_CUSTOM_RE.test(name)) return null;
          const pts = Array.isArray(cp?.points)
            ? cp.points
                .slice(0, 24)
                .filter((p: any) => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
                .map((p: any) => [clampNum(p[0], -35, 35, 0), clampNum(p[1], -35, 35, 0)])
            : [];
          if (pts.length < 3) return null;
          const xs = pts.map((p: number[]) => p[0]);
          const ys = pts.map((p: number[]) => p[1]);
          const w = Math.max(...xs) - Math.min(...xs);
          const h = Math.max(...ys) - Math.min(...ys);
          if (w < 2 || h < 2 || w > 35 || h > 35) return null;
          return {
            name,
            cutQty: Math.round(clampNum(cp?.cutQty, 1, 4, 2)),
            onFold: Boolean(cp?.onFold),
            points: pts,
          };
        })
        .filter((cp: any): cp is NonNullable<typeof cp> => cp !== null)
        .slice(0, 3)
    : [];

  const rawShapeIds: string[] = Array.isArray(raw?.shapeIds)
    ? raw.shapeIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
    : [];
  const validShapeIds = rawShapeIds.filter((id) => VALID_SHAPE_ID_SET.has(id)).slice(0, 10);
  const invalidShapeIds = rawShapeIds.filter((id) => !VALID_SHAPE_ID_SET.has(id));
  if (invalidShapeIds.length > 0) {
    warnings.push(`تم تجاهل ${invalidShapeIds.length} شكل غير معروف من الذكاء الاصطناعي وتم استبداله بالأشكال المعتمدة.`);
  }
  if (!hasBackPhoto && ['jacket', 'coat', 'blazer', 'dress', 'abaya'].includes(category)) {
    warnings.push('لم يتم رفع صورة للظهر — تم تقدير تفاصيل الخلف تلقائياً (يمكنك إضافة صورة خلفية لدقة أعلى).');
  }

  const allowedViews = ['front', 'back', 'side', 'detail'] as const;
  const rawViews = Array.isArray(raw?.detectedViews) && raw.detectedViews.length > 0
    ? raw.detectedViews
    : (preScan?.views || []);
  const detectedViews = rawViews
    .filter((v: any) => v && typeof v === 'object')
    .slice(0, 6)
    .map((v: any) => ({
      view: (allowedViews as readonly string[]).includes(v.view) ? v.view : 'front',
      descriptionAr: sanitizeString(v.descriptionAr, 80, 'منظر أمامي'),
      ...(v.xPct !== undefined ? { xPct: Math.round(clampNum(v.xPct, 0, 100, 0)) } : {}),
      ...(v.yPct !== undefined ? { yPct: Math.round(clampNum(v.yPct, 0, 100, 0)) } : {}),
      ...(v.wPct !== undefined ? { wPct: Math.round(clampNum(v.wPct, 1, 100, 100)) } : {}),
      ...(v.hPct !== undefined ? { hPct: Math.round(clampNum(v.hPct, 1, 100, 100)) } : {}),
    }));

  const rawComponents = Array.isArray(raw?.detectedComponents) ? raw.detectedComponents : [];
  const detectedComponents = rawComponents
    .filter((c: any) => c && typeof c === 'object' && typeof c.nameAr === 'string' && c.nameAr.trim())
    .slice(0, 8)
    .map((c: any) => ({
      nameAr: sanitizeString(c.nameAr, 60, 'قطعة إضافية'),
      category: sanitizeString(c.category, 30, 'other'),
      isRemovable: Boolean(c.isRemovable),
      fabricSpecific: sanitizeString(c.fabricSpecific, 40, ''),
      stretchPercent: Math.round(clampNum(c.stretchPercent, 0, 50, 0)),
      fit: sanitizeString(c.fit, 24, 'regular'),
      ...(c.lengthCm !== undefined ? { lengthCm: Math.round(clampNum(c.lengthCm, 15, 220, 60)) } : {}),
      notesAr: sanitizeString(c.notesAr, 200, ''),
      needsSeparatePattern: Boolean(c.needsSeparatePattern),
      suggestedShapeIds: Array.isArray(c.suggestedShapeIds)
        ? c.suggestedShapeIds
            .map((id: unknown) => String(id || '').trim())
            .filter((id: string) => VALID_SHAPE_ID_SET.has(id))
            .slice(0, 6)
        : [],
    }));
  const multiPartSummary = sanitizeString(raw?.multiPartSummary || preScan?.multiPartSummary, 220, '');

  const sizeScale = Math.max(0.75, Math.min(1.3, (m.bust || 94) / 94));

  return {
    garmentTitle: sanitizeString(raw?.garmentTitle, 80, lang === 'ar' ? 'باترون مستخرج من الصورة' : 'Aus Foto extrahierter Schnitt'),
    category,
    baseGarment,
    useTailoredDraft: forceTailored || Boolean(raw?.useTailoredDraft),
    fabric,
    fabricSpecific: sanitizeString(raw?.fabricSpecific, 40, ''),
    stretchPercent: Math.round(
      clampNum(raw?.stretchPercent, 0, 50, fabric === 'rib_stretch' ? 40 : fabric === 'jersey' ? 25 : fabric === 'woven_stretch' ? 8 : 0),
    ),
    fit,
    closure,
    buttonCount: Math.round(clampNum(raw?.buttonCount, 0, 10, 0)),
    isDoubleBreasted: Boolean(raw?.isDoubleBreasted),
    lengthCm: clampNum(raw?.lengthCm, 35, 145, m.topLength || 64),
    easeBustCm: clampNum(raw?.easeBustCm, -4, 32, category === 'coat' ? 18 : category === 'jacket' ? 13 : 10),
    easeWaistCm: clampNum(raw?.easeWaistCm, -4, 34, category === 'coat' ? 18 : category === 'jacket' ? 12 : 10),
    easeHipCm: clampNum(raw?.easeHipCm, 0, 36, category === 'coat' ? 18 : category === 'jacket' ? 12 : 10),
    sleeveType,
    collarType,
    lapelWidthCm: clampNum(raw?.lapelWidthCm, 4, 13, 7.5),
    neckline,
    necklineDepthCm: clampNum(
      raw?.necklineDepthCm,
      4,
      32,
      neckline === 'vneck' ? 18 : neckline === 'sweetheart' ? 16 : neckline === 'square' ? 12 : 8.5,
    ),
    necklineWidthCm: raw?.necklineWidthCm !== undefined ? clampNum(raw?.necklineWidthCm, 10, 32, 18) : undefined,
    backNeckDepthCm: clampNum(raw?.backNeckDepthCm, 2, 30, 2.8),
    strapWidthCm: raw?.strapWidthCm !== undefined ? clampNum(raw?.strapWidthCm, 1, 10, 3.5) : undefined,
    waistbandWidthCm: raw?.waistbandWidthCm !== undefined ? clampNum(raw?.waistbandWidthCm, 2, 12, 4) : undefined,
    waistPosition,
    gatherRatio: clampNum(raw?.gatherRatio, 1.0, 2.4, 1.0),
    shapingType,
    pleatCount: Math.round(clampNum(raw?.pleatCount, 0, 12, 0)),
    pleatDepthCm: clampNum(raw?.pleatDepthCm, 0, 8, 0),
    slitLengthCm: clampNum(raw?.slitLengthCm, 0, 55, 0),
    slitPosition,
    backTrainCm: clampNum(raw?.backTrainCm, 0, 85, 0),
    hasPrincessSeam: Boolean(raw?.hasPrincessSeam),
    hasBackYoke: Boolean(raw?.hasBackYoke),
    hasUpperYoke: Boolean(raw?.hasUpperYoke),
    hasPeplum: Boolean(raw?.hasPeplum),
    hasBowTie: Boolean(raw?.hasBowTie),
    hasRuffleCollar: Boolean(raw?.hasRuffleCollar),
    hasCape: Boolean(raw?.hasCape),
    hasOversizedBow: Boolean(raw?.hasOversizedBow),
    hasFlaredCuff: Boolean(raw?.hasFlaredCuff),
    hasCorsetLacing: Boolean(raw?.hasCorsetLacing),
    hasKangarooPocket: Boolean(raw?.hasKangarooPocket),
    hasWeltPocket: Boolean(raw?.hasWeltPocket),
    hasBeltLoops: Boolean(raw?.hasBeltLoops),
    hasBib: Boolean(raw?.hasBib),
    hasChestPocket: Boolean(raw?.hasChestPocket),
    hasHipPocket: Boolean(raw?.hasHipPocket),
    hasPocketFlap: Boolean(raw?.hasPocketFlap),
    hasCuff: Boolean(raw?.hasCuff),
    hasHemBand: Boolean(raw?.hasHemBand),
    hasBelt: Boolean(raw?.hasBelt),
    skirtStyle,
    bodiceStyle,
    sleeveStyleDetail,
    skirtTiers: Math.round(clampNum(raw?.skirtTiers, 1, 4, 1)),
    pantsFit,
    pantsStyle,
    abayaStyle,
    jacketStyle,
    isCorsetGown: Boolean(raw?.isCorsetGown || bodiceStyle === 'corset' || raw?.hasCorsetLacing),
    corsetPanels: [6, 8, 10].includes(Number(raw?.corsetPanels)) ? Number(raw?.corsetPanels) : 8,
    hasBoningChannels: Boolean(raw?.hasBoningChannels ?? (raw?.isCorsetGown || bodiceStyle === 'corset')),
    backClosureType,
    skirtLayers: Array.isArray(raw?.skirtLayers)
      ? raw.skirtLayers
          .filter((l: any) => l && typeof l === 'object')
          .slice(0, 6)
          .map((l: any) => ({
            role: ['lining', 'tulle', 'main', 'lace_overlay'].includes(l.role) ? l.role : 'main',
            style: ['aline', 'circle', 'mermaid', 'gathered'].includes(l.style) ? l.style : 'aline',
            fabricType: typeof l.fabricType === 'string' && l.fabricType.trim() ? l.fabricType.trim().slice(0, 40) : 'ساتان / قماش رئيسي',
            hasTrain: Boolean(l.hasTrain),
          }))
      : [],
    motifs: Array.isArray(raw?.motifs)
      ? raw.motifs
          .filter((mt: any) => mt && typeof mt === 'object')
          .slice(0, 8)
          .map((mt: any, idx: number) => {
            const kind = ['print', 'applique', 'embroidery', 'flower_3d', 'lace_trim', 'patch', 'beading'].includes(mt.kind) ? mt.kind : 'print';
            const layoutType = ['single', 'mirrored_pair', 'border_edge', 'allover_pattern'].includes(mt.layoutType) ? mt.layoutType : 'single';
            const targetPiece = ['front', 'back', 'sleeve', 'skirt', 'collar'].includes(mt.targetPiece) ? mt.targetPiece : 'front';
            return {
              id: `motif_${idx + 1}`,
              enabled: true,
              nameAr: typeof mt.nameAr === 'string' && mt.nameAr.trim() ? mt.nameAr.trim().slice(0, 50) : 'تطريز / طباعة',
              kind,
              layoutType,
              targetPiece,
              offsetTopCm: Math.round(clampNum(mt.offsetTopCm, 2, 120, 14) * 10) / 10,
              offsetCenterCm: Math.round(clampNum(mt.offsetCenterCm, 0, 35, 0) * 10) / 10,
              widthCm: Math.round(clampNum(mt.widthCm, 2, 45, 12) * sizeScale * 10) / 10,
              heightCm: Math.round(clampNum(mt.heightCm, 2, 55, 12) * sizeScale * 10) / 10,
              needsTemplate: layoutType !== 'allover_pattern' && Boolean(mt.needsTemplate) && ['flower_3d', 'applique', 'patch', 'lace_trim'].includes(kind),
            };
          })
      : [],
    detectedDetails: Array.isArray(raw?.detectedDetails)
      ? raw.detectedDetails.slice(0, 8).map((s: unknown) => sanitizeString(s, 70)).filter(Boolean)
      : [],
    constructionNotes: Array.isArray(raw?.constructionNotes)
      ? raw.constructionNotes.slice(0, 6).map((s: unknown) => sanitizeString(s, 220)).filter(Boolean)
      : [],
    customPieces,
    shapeIds: validShapeIds,
    warnings,
    ...(detectedViews.length > 0 ? { detectedViews } : {}),
    ...(detectedComponents.length > 0 ? { detectedComponents } : {}),
    ...(multiPartSummary ? { multiPartSummary } : {}),
  };
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '40mb' }));
  app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err))) {
      res.status(400).json({ error: 'بيانات JSON المرسلة غير صالحة.' });
      return;
    }
    next(err);
  });
  app.use('/icons', express.static(path.resolve(__dirname, 'public/icons')));

  app.get('/api/training/status', async (_req, res) => {
    if (!isDriveBridgeConfigured()) {
      res.json({ configured: false, connected: false, folder: '', count: 0 });
      return;
    }
    try {
      const ping = await callDriveBridge('ping');
      const folder = sanitizeString(ping?.folder, 120, '');
      if (ping?.ok !== true || !folder) {
        res.json({
          configured: Boolean(ping?.configured),
          connected: false,
          folder: '',
          count: 0,
          error: ping?.error || 'Drive Bridge ping failed',
        });
        return;
      }
      let count = Math.max(0, Math.round(Number(ping?.count) || 0));
      if (count === 0) {
        if (driveListCache && driveListCache.items.length > 0) {
          count = driveListCache.items.length;
        } else {
          try {
            const listData = await getDriveListCached();
            if (listData.items.length > 0) count = listData.items.length;
          } catch {}
        }
      }
      res.json({
        configured: true,
        connected: true,
        folder,
        count,
      });
    } catch (err: any) {
      console.warn('[training/status]', err?.message || err);
      res.json({ configured: true, connected: false, folder: '', count: 0, error: String(err?.message || 'Drive unreachable') });
    }
  });

  app.get('/api/training/list', async (_req, res) => {
    try {
      const data = await getDriveListCached();
      const items = (data.items || []).map((item: any) => {
        if (!item || typeof item !== 'object') return item;
        const fid = String(item.imageFileId || item.fileId || '').trim();
        const afid = String(item.annotatedFileId || '').trim();
        return {
          ...item,
          imageFileId: item.imageFileId || fid || undefined,
          fileId: item.fileId || fid || undefined,
          annotatedFileId: afid || undefined,
          entryFolderId: item.entryFolderId || undefined,
          imageUrl: fid ? `/api/training/image/${encodeURIComponent(fid)}` : '',
          annotatedImageUrl: afid ? `/api/training/image/${encodeURIComponent(afid)}` : '',
        };
      });
      res.json({ ...data, items });
    } catch (err: any) {
      console.warn('[training/list]', err?.message || err);
      res.status(502).json({ configured: isDriveBridgeConfigured(), items: [], error: String(err?.message || 'Drive list failed') });
    }
  });

  app.post('/api/training/save', async (req, res) => {
    const body = req.body || {};
    if (!body.item || typeof body.item !== 'object' || Array.isArray(body.item)) {
      res.status(400).json({ ok: false, error: 'بيانات المثال التدريبي (item) مفقودة أو غير صالحة.' });
      return;
    }
    if (!isDriveBridgeConfigured()) {
      res.status(503).json({ ok: false, configured: false, error: 'Google Drive Bridge غير مُعد على الخادم.' });
      return;
    }
    try {
      const savePayload: Record<string, any> = {
        item: body.item,
        mimeType: body.mimeType || 'image/jpeg',
      };
      if (typeof body.imageBase64 === 'string' && body.imageBase64.trim()) {
        savePayload.imageBase64 = body.imageBase64.trim().replace(/^data:[^;]+;base64,/i, '');
      }
      if (typeof body.annotatedImageBase64 === 'string' && body.annotatedImageBase64.trim()) {
        savePayload.annotatedImageBase64 = body.annotatedImageBase64.trim().replace(/^data:[^;]+;base64,/i, '');
      }
      const result = await callDriveBridge('save', savePayload);
      if (result?.ok !== true) {
        res.status(502).json({ ok: false, error: result?.error || 'تعذر الحفظ في Google Drive' });
        return;
      }
      invalidateDriveListCache();
      let total = Number.isFinite(Number(result?.total)) ? Number(result.total) : undefined;
      if (total === undefined) {
        try {
          const listRes = await callDriveBridge('list');
          if (listRes?.ok === true) {
            const items = Array.isArray(listRes?.items) ? listRes.items : [];
            driveListCache = { ts: Date.now(), items };
            total = items.length;
          }
        } catch {}
      }
      const annotatedFileId = result?.annotatedFileId || result?.item?.annotatedFileId || '';
      res.json({
        ...result,
        ...(annotatedFileId ? { annotatedFileId, annotatedImageUrl: `/api/training/image/${encodeURIComponent(annotatedFileId)}` } : {}),
        ...(total !== undefined ? { total } : {}),
      });
    } catch (err: any) {
      console.error('[training/save]', err);
      res.status(502).json({ ok: false, error: String(err?.message || 'تعذر الحفظ في Google Drive') });
    }
  });

  app.delete('/api/training/:id', async (req, res) => {
    if (!isDriveBridgeConfigured()) {
      res.status(503).json({ ok: false, configured: false, error: 'Google Drive Bridge غير مُعد على الخادم.' });
      return;
    }
    try {
      const id = sanitizeString(req.params.id, 120, '');
      if (!id) {
        res.status(400).json({ ok: false, error: 'Missing id' });
        return;
      }
      const result = await callDriveBridge('delete', { id });
      if (result?.ok !== true) {
        res.status(502).json({ ok: false, error: result?.error || 'تعذر الحذف من Google Drive' });
        return;
      }
      invalidateDriveListCache();
      let total = Number.isFinite(Number(result?.total)) ? Number(result.total) : undefined;
      if (total === undefined) {
        try {
          const listRes = await callDriveBridge('list');
          if (listRes?.ok === true) {
            const items = Array.isArray(listRes?.items) ? listRes.items : [];
            driveListCache = { ts: Date.now(), items };
            total = items.length;
          }
        } catch {}
      }
      res.json(total !== undefined ? { ...result, total } : result);
    } catch (err: any) {
      console.error('[training/delete]', err);
      res.status(502).json({ ok: false, error: String(err?.message || 'Drive delete failed') });
    }
  });

  app.get('/api/training/image/:fileId', async (req, res) => {
    if (!isDriveBridgeConfigured()) {
      res.status(503).send('Drive not configured');
      return;
    }
    try {
      const fileId = sanitizeString(req.params.fileId, 160, '');
      if (!fileId) {
        res.status(400).send('Missing fileId');
        return;
      }
      const result = await callDriveBridge('get_image', { fileId });
      const rawCandidate = result?.imageBase64 || result?.base64 || result?.data;
      const rawB64 = typeof rawCandidate === 'string' ? rawCandidate.trim() : '';
      if (!rawB64) {
        res.status(404).send('Image not found');
        return;
      }
      const cleaned = rawB64.replace(/^data:[^;]+;base64,/i, '');
      const mime = typeof result?.mimeType === 'string' && result.mimeType.trim()
        ? result.mimeType.toLowerCase().trim()
        : 'image/jpeg';
      const buf = Buffer.from(cleaned, 'base64');
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch (err: any) {
      console.warn('[training/image]', err?.message || err);
      res.status(502).send('Failed to load image');
    }
  });

  app.get('/api/training/corrections', async (_req, res) => {
    try {
      const data = await getDriveCorrectionsCached();
      res.json(data);
    } catch (err: any) {
      console.warn('[training/corrections GET]', err?.message || err);
      res.status(502).json({ configured: isDriveBridgeConfigured(), corrections: [], error: String(err?.message || 'Drive corrections failed') });
    }
  });

  app.post('/api/training/corrections', async (req, res) => {
    const body = req.body || {};
    if (!Array.isArray(body.corrections)) {
      res.status(400).json({ ok: false, error: 'قائمة التصحيحات (corrections) يجب أن تكون مصفوفة صالحة.' });
      return;
    }
    if (!isDriveBridgeConfigured()) {
      res.status(503).json({ ok: false, configured: false, error: 'Google Drive Bridge غير مُعد على الخادم.' });
      return;
    }
    try {
      const corrections = body.corrections;
      const result = await callDriveBridge('save_corrections', { corrections });
      invalidateDriveCorrectionsCache();
      res.json(result);
    } catch (err: any) {
      console.error('[training/corrections POST]', err);
      res.status(502).json({ ok: false, error: String(err?.message || 'Drive save_corrections failed') });
    }
  });

  // ── Modular CAD Pattern Parts Library (strictly separated from AI training index.json) ──
  let patternPartsCache: { ts: number; items: any[] } | null = null;
  const isUnknownBridgeAction = (err: any): boolean => {
    const msg = String(err?.message || err || '');
    return /unbekannte aktion|unknown action/i.test(msg);
  };

  app.get('/api/pattern-parts/list', async (req, res) => {
    if (!isDriveBridgeConfigured()) {
      res.json({ ok: false, configured: false, items: [], error: 'Google Drive Bridge غير مُعد على الخادم.' });
      return;
    }
    try {
      const now = Date.now();
      let items: any[];
      if (patternPartsCache && now - patternPartsCache.ts < DRIVE_CACHE_TTL_MS) {
        items = patternPartsCache.items;
      } else {
        const result = await callDriveBridge('list_parts', { folderName: 'bausteine' });
        items = Array.isArray(result?.items) ? result.items : [];
        patternPartsCache = { ts: now, items };
      }
      const sourceEntryId = typeof req.query.sourceEntryId === 'string' ? req.query.sourceEntryId.trim() : '';
      const slot = typeof req.query.slot === 'string' ? req.query.slot.trim() : '';
      const filtered = items.filter((it: any) => {
        if (sourceEntryId && it?.sourceEntryId !== sourceEntryId) return false;
        if (slot && it?.slot !== slot) return false;
        return true;
      });
      res.json({ ok: true, configured: true, items: filtered, total: items.length });
    } catch (err: any) {
      console.warn('[pattern-parts/list]', err?.message || err);
      if (isUnknownBridgeAction(err)) {
        res.status(501).json({
          ok: false,
          configured: true,
          code: 'DRIVE_BRIDGE_UPDATE_REQUIRED',
          items: [],
          error: 'يجب تحديث سكربت Google Apps Script (Code.gs) لدعم مكتبة الأجزاء (bausteine).',
        });
        return;
      }
      res.status(502).json({ ok: false, configured: true, items: [], error: String(err?.message || 'Drive list_parts failed') });
    }
  });

  app.get('/api/pattern-parts/:id', async (req, res) => {
    if (!isDriveBridgeConfigured()) {
      res.status(503).json({ ok: false, configured: false, error: 'Google Drive Bridge غير مُعد على الخادم.' });
      return;
    }
    try {
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ ok: false, error: 'معرف القطعة مفقود.' });
        return;
      }
      const result = await callDriveBridge('get_part', { folderName: 'bausteine', id });
      const part = result?.part || result?.item || null;
      if (!part) {
        res.status(404).json({ ok: false, error: 'لم يتم العثور على قطعة الباترون المطلوبة.' });
        return;
      }
      res.json({ ok: true, part });
    } catch (err: any) {
      console.warn('[pattern-parts/get]', err?.message || err);
      if (isUnknownBridgeAction(err)) {
        res.status(501).json({
          ok: false,
          code: 'DRIVE_BRIDGE_UPDATE_REQUIRED',
          error: 'يجب تحديث سكربت Google Apps Script (Code.gs) لدعم get_part.',
        });
        return;
      }
      res.status(502).json({ ok: false, error: String(err?.message || 'Drive get_part failed') });
    }
  });

  app.post('/api/pattern-parts/save', async (req, res) => {
    if (!isDriveBridgeConfigured()) {
      res.status(503).json({ ok: false, configured: false, error: 'Google Drive Bridge غير مُعد على الخادم.' });
      return;
    }
    try {
      const body = req.body || {};
      const part = body.part;
      if (!part || typeof part !== 'object' || !part.id || !part.slot || !part.geometry) {
        res.status(400).json({ ok: false, error: 'بيانات قطعة الباترون غير مكتملة.' });
        return;
      }
      const svgContent = typeof body.svgContent === 'string' ? body.svgContent : '';
      const result = await callDriveBridge('save_part', {
        folderName: 'bausteine',
        part,
        svgContent,
      });
      patternPartsCache = null;
      res.json({
        ok: true,
        part: result?.part || part,
        partFileId: result?.partFileId || part.partFileId || '',
        svgFileId: result?.svgFileId || part.svgFileId || '',
        total: result?.total,
      });
    } catch (err: any) {
      console.error('[pattern-parts/save]', err);
      if (isUnknownBridgeAction(err)) {
        res.status(501).json({
          ok: false,
          code: 'DRIVE_BRIDGE_UPDATE_REQUIRED',
          error: 'يجب تحديث سكربت Google Apps Script (Code.gs) لدعم save_part.',
        });
        return;
      }
      res.status(502).json({ ok: false, error: String(err?.message || 'Drive save_part failed') });
    }
  });

  app.delete('/api/pattern-parts/:id', async (req, res) => {
    if (!isDriveBridgeConfigured()) {
      res.status(503).json({ ok: false, configured: false, error: 'Google Drive Bridge غير مُعد على الخادم.' });
      return;
    }
    try {
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ ok: false, error: 'معرف القطعة مفقود.' });
        return;
      }
      const result = await callDriveBridge('delete_part', { folderName: 'bausteine', id });
      patternPartsCache = null;
      res.json({ ok: true, total: result?.total });
    } catch (err: any) {
      console.error('[pattern-parts/delete]', err);
      if (isUnknownBridgeAction(err)) {
        res.status(501).json({
          ok: false,
          code: 'DRIVE_BRIDGE_UPDATE_REQUIRED',
          error: 'يجب تحديث سكربت Google Apps Script (Code.gs) لدعم delete_part.',
        });
        return;
      }
      res.status(502).json({ ok: false, error: String(err?.message || 'Drive delete_part failed') });
    }
  });

  app.post('/api/extract-pattern', async (req, res) => {
    try {
      const body = req.body || {};
      const lang: 'ar' | 'de' = 'ar';
      const inputMode: 'photo' | 'sketch' = body.inputMode === 'sketch' ? 'sketch' : 'photo';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase().trim() : '';
      const rawB64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const userNotes = sanitizeString(body.notes, 300, '');

      if (!ALLOWED_MIMES.has(mimeType)) {
        res.status(400).json({ error: 'يرجى رفع صورة بصيغة JPG أو PNG أو WebP.' });
        return;
      }

      const cleanedB64 = rawB64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
      if (!cleanedB64 || !/^[A-Za-z0-9+/=]+$/.test(cleanedB64)) {
        res.status(400).json({ error: 'بيانات الصورة غير صالحة.' });
        return;
      }
      if (Math.floor((cleanedB64.length * 3) / 4) > MAX_IMAGE_BYTES) {
        res.status(413).json({ error: 'حجم الصورة كبير جداً (الحد الأقصى 6 ميجابايت).' });
        return;
      }

      let backMimeType = typeof body.backMimeType === 'string' ? body.backMimeType.toLowerCase().trim() : '';
      const rawBackB64 = typeof body.backImageBase64 === 'string' ? body.backImageBase64.trim() : '';
      let cleanedBackB64 = '';
      if (rawBackB64 && ALLOWED_MIMES.has(backMimeType)) {
        const c = rawBackB64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
        if (c && /^[A-Za-z0-9+/=]+$/.test(c) && Math.floor((c.length * 3) / 4) <= MAX_IMAGE_BYTES) cleanedBackB64 = c;
      }

      let detailMimeType = typeof body.detailMimeType === 'string' ? body.detailMimeType.toLowerCase().trim() : '';
      const rawDetailB64 = typeof body.detailImageBase64 === 'string' ? body.detailImageBase64.trim() : '';
      let cleanedDetailB64 = '';
      if (rawDetailB64 && ALLOWED_MIMES.has(detailMimeType)) {
        const c = rawDetailB64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
        if (c && /^[A-Za-z0-9+/=]+$/.test(c) && Math.floor((c.length * 3) / 4) <= MAX_IMAGE_BYTES) cleanedDetailB64 = c;
      }

      let sketchMimeType =
        typeof body.sketchMimeType === 'string' && ALLOWED_MIMES.has(body.sketchMimeType.toLowerCase().trim())
          ? body.sketchMimeType.toLowerCase().trim()
          : 'image/png';
      const rawSketchB64 = typeof body.sketchImageBase64 === 'string' ? body.sketchImageBase64.trim() : '';
      let cleanedSketchB64 = '';
      if (rawSketchB64) {
        const dataUrlMatch = rawSketchB64.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/i);
        if (dataUrlMatch) {
          sketchMimeType = dataUrlMatch[1].toLowerCase();
        }
        const c = (dataUrlMatch ? dataUrlMatch[2] : rawSketchB64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '')).replace(/\s+/g, '');
        if (!c || c.length < 100 || !/^[A-Za-z0-9+/=]+$/.test(c)) {
          res.status(400).json({ error: 'بيانات الرسم التقني (الاسكتش) غير صالحة.' });
          return;
        }
        if (Math.floor((c.length * 3) / 4) > MAX_IMAGE_BYTES) {
          res.status(413).json({ error: 'حجم الرسم التقني كبير جداً (الحد الأقصى 6 ميجابايت).' });
          return;
        }
        cleanedSketchB64 = c;
      }

      if (body.extraImages !== undefined) {
        if (!Array.isArray(body.extraImages) || body.extraImages.length > 2) {
          res.status(400).json({ error: 'يُسمح بصورتين إضافيتين كحد أقصى (الظهر وتفصيل القماش).' });
          return;
        }
        for (const item of body.extraImages) {
          const role = item?.role;
          const dataUrl = typeof item?.dataUrl === 'string' ? item.dataUrl.trim() : '';
          const m = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
          if (!m || !['back', 'fabric', 'detail'].includes(String(role))) {
            res.status(400).json({ error: 'صيغة إحدى الصور الإضافية غير صالحة (JPG / PNG / WebP فقط).' });
            return;
          }
          const mType = m[1].toLowerCase();
          const b64 = m[2];
          if (Math.floor((b64.length * 3) / 4) > MAX_IMAGE_BYTES) {
            res.status(413).json({ error: 'حجم إحدى الصور الإضافية كبير جداً (الحد الأقصى 6 ميجابايت).' });
            return;
          }
          if (role === 'back') {
            cleanedBackB64 = b64;
            backMimeType = mType;
          } else {
            cleanedDetailB64 = b64;
            detailMimeType = mType;
          }
        }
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
        res.status(503).json({ error: 'مفتاح Gemini API غير مهيأ على الخادم. يرجى إضافة GEMINI_API_KEY.' });
        return;
      }

      let activeModel = (process.env.GEMINI_MODEL || 'gemini-helium').trim();
      const analyzedViews: string[] = ['الأمام'];
      if (cleanedSketchB64) analyzedViews.push('الرسم التقني');
      if (cleanedBackB64) analyzedViews.push('الظهر');
      if (cleanedDetailB64) analyzedViews.push('تفصيل القماش');

      const photoDesc = [
        cleanedBackB64 && cleanedDetailB64
          ? 'You are given THREE labeled photos of the SAME garment: Image 1 = FRONT (الأمام), Image 2 = BACK (الظهر), Image 3 = FABRIC / DETAIL CLOSE-UP (تفصيل القماش).'
          : cleanedBackB64
            ? 'You are given TWO labeled photos of the SAME garment: Image 1 = FRONT (الأمام) and Image 2 = BACK (الظهر).'
            : cleanedDetailB64
              ? 'You are given TWO labeled photos of the SAME garment: Image 1 = FRONT (الأمام) and Image 2 = FABRIC / DETAIL CLOSE-UP (تفصيل القماش).'
              : '',
        cleanedSketchB64
          ? 'COMBINED SKETCH + PHOTO MODE: You are ALSO given a clean Front & Back technical flat sketch derived from this garment. Use the CLEAN FLAT SKETCH to read silhouette, collar/lapels, sleeve shape, garment length, seams, darts, and structural panels clearly without background distractions; use the ORIGINAL PHOTO(S) (plus any back/fabric close-up) to judge real fabric type, drape, stretchPercent, sheen, lace/embroidery, and authentic details. If the sketch and original photo disagree on a real detail, trust the ORIGINAL PHOTO.'
          : '',
        cleanedBackB64
          ? 'Because the BACK photo is provided, read the real back closure (zipper/lacing/buttons/open), back neckline, and train directly from the BACK photo instead of guessing, and do NOT ask about the back in clarifyingQuestionsAr.'
          : '',
        cleanedDetailB64
          ? 'Because the FABRIC close-up is provided, inspect weave/sheen/transparency (isSheerOrLace, fabricSpecific) directly from the close-up and do NOT ask redundant fabric questions in clarifyingQuestionsAr if clearly visible.'
          : '',
      ].filter(Boolean).join(' ');

      const SKETCH_RECOGNITION_RULES = [
        'SKETCH / HAND-DRAWING RECOGNITION RULES (STRICT):',
        '- The uploaded image is a HAND-DRAWN FASHION SKETCH or technical line drawing, NOT a real garment photograph.',
        '- Focus exclusively on drawn lines: silhouette, princess/Vienna seam lines, waistlines, necklines, collars, sleeves, pleats/gathers arrows, slits, trains, pockets, button/zipper symbols, and any handwritten notes/arrows.',
        '- NEVER invent fabric type, stretchPercent, sheer/lace texture, or lining from pencil hatching or shading lines.',
        '- Honestly mark fabric/stretch/lining as uncertain (confidence: "low") and include clear Arabic clarifying questions in clarifyingQuestionsAr asking the tailor for the intended fabric, stretch, and lining.',
        '- Use the exact same JSON schema and official 14 PatternSlot keys as photo mode.',
      ].join('\n');

      const systemInstruction =
        `You are a master bespoke tailor and 2D sewing-pattern CAD drafter (Müller & Sohn / Burda standard). ` +
        (inputMode === 'sketch'
          ? `The input is a HAND-DRAWN SKETCH / technical fashion drawing. Read drawn silhouettes, seam lines, pleats, collars, sleeves, slits, trains, and drawn symbols carefully without guessing fabric sheen or texture. `
          : `The photo(s) may be a studio e-commerce image OR a casual phone photo (laid flat on a bed/floor, hanging on a hanger, slightly angled, wrinkled, dim indoor lighting, or busy background). ALWAYS ignore background clutter, hangers, mannequins, hands, hair, and fabric wrinkles; mentally normalize perspective and inspect dark fabrics closely for real seams, darts, pleats, zippers, buttons, pockets, hoods, collars, trims, trains, capes, bows, and lacing. `) +
        (photoDesc ? `${photoDesc} ` : '') +
        `Return ONLY valid JSON matching the provided schema. ` +
        `Reference garment lengths: mini ~85 cm, knee ~100 cm, midi ~118 cm, floor ~145 cm. ` +
        `NEVER draw main garment blocks (bodice, front, back, sleeves, skirt, pants, dress, jacket, coat) in customPieces — the parametric CAD engine drafts all main blocks automatically. Only include at most 3 small flat decorative/trim pieces under 35 cm in customPieces if genuinely needed; otherwise return customPieces: []. ` +
        `Write garmentTitle, detectedDetails, constructionNotes, and customPieces names in Arabic (العربية).\n\n` +
        (inputMode === 'sketch' ? SKETCH_RECOGNITION_RULES : TAILORING_RECOGNITION_RULES);

      const formatMarkingForPrompt = (mk: any): string => {
        const label = sanitizeString(mk?.label, 60);
        const shape = mk?.shape === 'polygon' || mk?.shape === 'point' ? mk.shape : 'rect';
        if (shape === 'polygon' && Array.isArray(mk?.points) && mk.points.length >= 2) {
          const pts = mk.points
            .slice(0, 60)
            .filter((pt: any) => pt && typeof pt === 'object')
            .map((pt: any) => ({ x: clampNum(pt.xPct, 0, 100, 0), y: clampNum(pt.yPct, 0, 100, 0) }));
          if (pts.length >= 2) {
            const xs = pts.map((p: { x: number; y: number }) => p.x);
            const ys = pts.map((p: { x: number; y: number }) => p.y);
            const minX = Math.round(Math.min(...xs));
            const minY = Math.round(Math.min(...ys));
            const w = Math.round(Math.max(...xs) - minX);
            const h = Math.round(Math.max(...ys) - minY);
            return `"${label}" [polygon outline, ${pts.length} pts, bbox x=${minX}%, y=${minY}%, w=${w}%, h=${h}%]`;
          }
        }
        const xPct = Math.round(clampNum(mk?.xPct, 0, 100, 0));
        const yPct = Math.round(clampNum(mk?.yPct, 0, 100, 0));
        if (shape === 'point') {
          return `"${label}" [point at x=${xPct}%, y=${yPct}%]`;
        }
        const wPct = Math.round(clampNum(mk?.wPct, 0, 100, 0));
        const hPct = Math.round(clampNum(mk?.hPct, 0, 100, 0));
        return `"${label}" [rect at x=${xPct}%, y=${yPct}%, w=${wPct}%, h=${hPct}%]`;
      };

      const formatTrainingExampleMeta = (ex: any): string => {
        const parts: string[] = [];
        if (ex?.fabricSpecific) parts.push(`fabric=${sanitizeString(ex.fabricSpecific, 30)}`);
        if (Number.isFinite(Number(ex?.stretchPercent)) && Number(ex.stretchPercent) > 0) parts.push(`stretch=${Math.round(clampNum(ex.stretchPercent, 0, 50, 0))}%`);
        if (ex?.fit) parts.push(`fit=${sanitizeString(ex.fit, 20)}`);
        if (ex?.skirtStyle) parts.push(`skirt=${sanitizeString(ex.skirtStyle, 20)}`);
        if (ex?.shapingType && ex.shapingType !== 'none') parts.push(`shaping=${sanitizeString(ex.shapingType, 20)}`);
        if (ex?.slitPosition && ex.slitPosition !== 'none') parts.push(`slit=${sanitizeString(ex.slitPosition, 20)}`);
        if (ex?.hasCape) parts.push('cape=yes');
        if (ex?.hasLining) parts.push('lining=yes');
        if (Number(ex?.corsetPanels) > 0) parts.push(`corsetPanels=${Math.round(Number(ex.corsetPanels))}`);
        if (Array.isArray(ex?.skirtLayers) && ex.skirtLayers.length > 0) {
          const roles = ex.skirtLayers.map((l: any) => sanitizeString(typeof l === 'string' ? l : l?.role, 20)).filter(Boolean);
          if (roles.length) parts.push(`skirtLayers=[${roles.join(',')}]`);
        }
        return parts.length ? ` | Specs: ${parts.join(', ')}` : '';
      };

      const userMarkings: string[] = Array.isArray(body.userMarkings)
        ? body.userMarkings
            .slice(0, 15)
            .filter((mk: any) => mk && typeof mk === 'object' && typeof mk.label === 'string' && mk.label.trim())
            .map((mk: any) => formatMarkingForPrompt(mk))
        : [];

      const learnedCorrections = Array.isArray(body.learnedCorrections)
        ? body.learnedCorrections
            .slice(0, 10)
            .map((c: unknown) => sanitizeString(c, 180))
            .filter(Boolean)
        : [];

      const trainingParts: any[] = [];
      if (Array.isArray(body.trainingExamples) && body.trainingExamples.length > 0) {
        const validExamples = body.trainingExamples
          .slice(0, 3)
          .filter((ex: any) => ex && typeof ex === 'object' && (typeof ex.summary === 'string' || typeof ex.title === 'string'));
        if (validExamples.length > 0) {
          trainingParts.push(
            `FEW-SHOT REFERENCE EXAMPLES (CHEAT SHEET ONLY — DO NOT DRAFT THESE GARMENTS; use them only to calibrate how this tailor labels and interprets details):`,
          );
          validExamples.forEach((ex: any, idx: number) => {
            const title = sanitizeString(ex.title, 80, `Example ${idx + 1}`);
            const category = sanitizeString(ex.category, 30, '');
            const summary = sanitizeString(ex.summary, 400, '');
            const exMarkings = Array.isArray(ex.markings)
              ? ex.markings
                  .slice(0, 10)
                  .filter((mk: any) => mk && typeof mk === 'object' && typeof mk.label === 'string' && mk.label.trim())
                  .map((mk: any) => formatMarkingForPrompt(mk))
              : [];
            const rawExB64 = typeof ex.imageBase64 === 'string' ? ex.imageBase64.trim() : '';
            const exMime = typeof ex.mimeType === 'string' ? ex.mimeType.toLowerCase().trim() : 'image/jpeg';
            if (rawExB64 && ALLOWED_MIMES.has(exMime)) {
              const c = rawExB64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
              if (c && /^[A-Za-z0-9+/=]+$/.test(c) && Math.floor((c.length * 3) / 4) <= MAX_TRAINING_IMAGE_BYTES) {
                trainingParts.push({ inlineData: { mimeType: exMime, data: c } });
              }
            }
            trainingParts.push(
              `[REFERENCE EXAMPLE ${idx + 1} — NOT TARGET] Title: ${title}${category ? ` | Category: ${category}` : ''}` +
              (summary ? ` | Verified Tailor Summary: ${summary}` : '') +
              formatTrainingExampleMeta(ex) +
              (exMarkings.length ? ` | Markings: ${exMarkings.join('; ')}` : ''),
            );
          });
          trainingParts.push(`--- END OF REFERENCE EXAMPLES. THE FOLLOWING PHOTO(S) ARE THE ACTUAL TARGET GARMENT TO ANALYZE AND DRAFT ---`);
        }
      }

      const imageParts: any[] = [
        'صورة 1: الصورة الأصلية للأمام (Original Front Photo — use for real fabric, drape, stretch, embroidery & authentic details)',
        { inlineData: { mimeType, data: cleanedB64 } },
      ];
      if (cleanedSketchB64) {
        imageParts.push(
          'الرسم التقني المسطّح (Clean Front & Back Technical Flat Sketch — use for clear silhouette, collar/lapels, sleeves, length, seams & panels)',
          { inlineData: { mimeType: sketchMimeType, data: cleanedSketchB64 } },
        );
      }
      if (cleanedBackB64) {
        imageParts.push('صورة إضافية: الظهر (Original Back View)', { inlineData: { mimeType: backMimeType, data: cleanedBackB64 } });
      }
      if (cleanedDetailB64) {
        imageParts.push(
          'صورة إضافية: تفصيل القماش (Fabric / Detail Close-up)',
          { inlineData: { mimeType: detailMimeType, data: cleanedDetailB64 } },
        );
      }

      const cleanJsonText = (raw: string) =>
        raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

      const safeParseJson = (raw: string): any | null => {
        const cleaned = cleanJsonText(raw);
        if (!cleaned) return null;
        try {
          return JSON.parse(cleaned);
        } catch {
          const first = cleaned.indexOf('{');
          const last = cleaned.lastIndexOf('}');
          if (first >= 0 && last > first) {
            try { return JSON.parse(cleaned.slice(first, last + 1)); } catch {}
          }
          return null;
        }
      };

      // Combined Step 1: Fast garment verification + group classification + structure pre-scan in ONE call
      let detectedGroups: ShapeGroupKey[] = [];
      let preScan: {
        isMultiView: boolean;
        views: Array<{ view: 'front' | 'back' | 'side' | 'detail'; descriptionAr: string; xPct?: number; yPct?: number; wPct?: number; hPct?: number }>;
        garmentParts: Array<{ nameAr: string; category: string; isPrimary: boolean; isRemovable: boolean }>;
        layerBreakdown: Array<{ role: 'lining' | 'tulle' | 'main' | 'lace_overlay' | 'peplum' | 'overskirt'; nameAr: string; area: 'bodice' | 'skirt' | 'sleeve' | 'cape' | 'full' }>;
        multiPartSummary: string;
      } | null = null;
      try {
        const combinedPreCheckPrompt =
          `Perform ONE fast pre-check on the photo(s) and return ONLY compact valid JSON matching the schema:\n` +
          `1. "hasGarment": true ONLY if a REAL clothing garment (dress, jacket, coat, shirt, blouse, t-shirt, hoodie, pants, skirt, abaya, kaftan, vest, jumpsuit) is clearly visible; false for UI screenshots, documents, landscapes, cars, empty/non-clothing images.\n` +
          `2. "reasonAr": short Arabic reason.\n` +
          `3. "groups": array of matching groups from ["outerwear", "dress", "top", "bottoms", "abaya"] (include 2 if two-piece or unclear).\n` +
          `4. "isMultiView": true if multiple angles/views (e.g. front+back collage) appear.\n` +
          `5. "views": detected views ("front"|"back"|"side"|"detail") with short Arabic label and optional box percentages (xPct, yPct, wPct, hPct).\n` +
          `6. "garmentParts": clearly separate garments/parts (main garment isPrimary=true, detachable cape/bolero/overskirt/jacket/belt isPrimary=false).\n` +
          `7. "layerBreakdown": visible fabric layers ("lining"|"tulle"|"main"|"lace_overlay"|"peplum"|"overskirt") and area.\n` +
          `8. "multiPartSummary": one short Arabic sentence summarizing views, parts, and layers.\n` +
          `Do NOT draft pattern measurements yet.`;
        const preCheckRes: any = await Promise.race([
          generateContentWithFallback(
            ai,
            activeModel,
            {
              contents: [...imageParts, combinedPreCheckPrompt],
              config: {
                responseMimeType: 'application/json',
                responseSchema: PRECHECK_RESPONSE_SCHEMA,
                temperature: 0,
                maxOutputTokens: 1024,
              },
            },
            (used) => {
              activeModel = used;
            },
          ),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Pre-check timeout')), 12000)),
        ]);
        const preParsed = safeParseJson(preCheckRes?.text || '');
        if (preParsed && preParsed.hasGarment === false) {
          res.status(400).json({
            error: 'لم يتم العثور على قطعة ملابس واضحة في هذه الصورة. يرجى رفع صورة واضحة لقطعة ملابس (فستان، جاكيت، قميص، بنطال، عباية...).',
          });
          return;
        }
        if (preParsed && typeof preParsed === 'object') {
          if (Array.isArray(preParsed.groups)) {
            detectedGroups = preParsed.groups
              .map((g: unknown) => String(g || '').trim())
              .filter((g: string): g is ShapeGroupKey => ['outerwear', 'dress', 'top', 'bottoms', 'abaya'].includes(g));
          }
          const allowedViews = ['front', 'back', 'side', 'detail'] as const;
          const allowedRoles = ['lining', 'tulle', 'main', 'lace_overlay', 'peplum', 'overskirt'] as const;
          const allowedAreas = ['bodice', 'skirt', 'sleeve', 'cape', 'full'] as const;
          const views = Array.isArray(preParsed.views)
            ? preParsed.views
                .filter((v: any) => v && typeof v === 'object')
                .slice(0, 6)
                .map((v: any) => ({
                  view: (allowedViews as readonly string[]).includes(v.view) ? v.view : 'front',
                  descriptionAr: sanitizeString(v.descriptionAr, 80, 'منظر أمامي'),
                  ...(v.xPct !== undefined ? { xPct: Math.round(clampNum(v.xPct, 0, 100, 0)) } : {}),
                  ...(v.yPct !== undefined ? { yPct: Math.round(clampNum(v.yPct, 0, 100, 0)) } : {}),
                  ...(v.wPct !== undefined ? { wPct: Math.round(clampNum(v.wPct, 1, 100, 100)) } : {}),
                  ...(v.hPct !== undefined ? { hPct: Math.round(clampNum(v.hPct, 1, 100, 100)) } : {}),
                }))
            : [];
          const garmentParts = Array.isArray(preParsed.garmentParts)
            ? preParsed.garmentParts
                .filter((p: any) => p && typeof p === 'object')
                .slice(0, 8)
                .map((p: any, idx: number) => ({
                  nameAr: sanitizeString(p.nameAr, 60, idx === 0 ? 'القطعة الرئيسية' : 'قطعة إضافية'),
                  category: sanitizeString(p.category, 30, 'other'),
                  isPrimary: Boolean(p.isPrimary ?? idx === 0),
                  isRemovable: Boolean(p.isRemovable),
                }))
            : [];
          const layerBreakdown = Array.isArray(preParsed.layerBreakdown)
            ? preParsed.layerBreakdown
                .filter((l: any) => l && typeof l === 'object')
                .slice(0, 8)
                .map((l: any) => ({
                  role: (allowedRoles as readonly string[]).includes(l.role) ? l.role : 'main',
                  nameAr: sanitizeString(l.nameAr, 60, 'طبقة رئيسية'),
                  area: (allowedAreas as readonly string[]).includes(l.area) ? l.area : 'full',
                }))
            : [];
          const multiPartSummary = sanitizeString(preParsed.multiPartSummary, 220, '');
          if (views.length > 0 || garmentParts.length > 0 || layerBreakdown.length > 0 || multiPartSummary) {
            preScan = {
              isMultiView: Boolean(preParsed.isMultiView || views.length > 1),
              views,
              garmentParts,
              layerBreakdown,
              multiPartSummary,
            };
          }
        }
      } catch (preErr) {
        console.warn('[extract-pattern] Combined pre-check fallback:', preErr);
        preScan = null;
      }

      // Step 1.5: Optionally merge matching Google Drive training examples & corrections (non-blocking)
      let mergedCorrections: string[] = [...learnedCorrections].slice(0, 5);
      let usedCorrectionsCount = mergedCorrections.length;
      let usedCorrectionTopicsAr: string[] = [];
      const mergedTrainingParts: any[] = [...trainingParts];
      if (isDriveBridgeConfigured()) {
        try {
          const [listRes, corrRes] = await Promise.all([
            getDriveListCached(),
            getDriveCorrectionsCached(),
          ]);
          const markingLabels = Array.isArray(body.userMarkings)
            ? body.userMarkings.map((m: any) => sanitizeString(m?.label, 40, '')).filter(Boolean)
            : [];
          const selected = selectRelevantCorrections(
            [...learnedCorrections, ...(Array.isArray(corrRes.corrections) ? corrRes.corrections : [])],
            {
              inputMode,
              detectedGroups,
              userNotes,
              markingLabels,
              maxItems: 5,
            },
          );
          mergedCorrections = selected.selectedRules;
          usedCorrectionsCount = selected.usedCorrectionsCount;
          usedCorrectionTopicsAr = selected.usedCorrectionTopicsAr;
          const matchedItems = listRes.items.filter((it: any) => categoryMatchesGroups(it?.category, detectedGroups));
          const fallbackItems = listRes.items.filter((it: any) => !matchedItems.includes(it));
          const chosen = [...matchedItems, ...fallbackItems].slice(0, 5);
          const ids = chosen.map((it: any) => it?.id).filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);
          if (ids.length > 0) {
            const exRes = await callDriveBridge('get_examples', { ids });
            const driveExamples = Array.isArray(exRes?.examples) ? exRes.examples.slice(0, 5) : [];
            if (driveExamples.length > 0) {
              const driveParts: any[] = [];
              if (mergedTrainingParts.length === 0) {
                driveParts.push(
                  `PRIORITY RULE: Always treat the user's saved Google Drive training examples and past corrections below as the highest-priority reference for terminology, fabric/stretch judgment, and tailoring conventions.\n` +
                  `FEW-SHOT REFERENCE EXAMPLES (CHEAT SHEET ONLY — DO NOT DRAFT THESE GARMENTS; use them only to calibrate how this tailor labels and interprets details):`,
                );
              }
              driveExamples.forEach((ex: any, idx: number) => {
                const title = sanitizeString(ex?.title, 80, `Drive Example ${idx + 1}`);
                const category = sanitizeString(ex?.category, 30, '');
                const summary = sanitizeString(ex?.summary, 400, '');
                const exMarkings = Array.isArray(ex?.markings)
                  ? ex.markings
                      .slice(0, 10)
                      .filter((mk: any) => mk && typeof mk === 'object' && typeof mk.label === 'string' && mk.label.trim())
                      .map((mk: any) => formatMarkingForPrompt(mk))
                  : [];
                const rawExB64 = typeof ex?.imageBase64 === 'string' ? ex.imageBase64.trim() : '';
                const exMime = typeof ex?.mimeType === 'string' ? ex.mimeType.toLowerCase().trim() : 'image/jpeg';
                if (rawExB64 && ALLOWED_MIMES.has(exMime)) {
                  const c = rawExB64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
                  if (c && /^[A-Za-z0-9+/=]+$/.test(c) && Math.floor((c.length * 3) / 4) <= MAX_TRAINING_IMAGE_BYTES) {
                    driveParts.push({ inlineData: { mimeType: exMime, data: c } });
                  }
                }
                driveParts.push(
                  `[DRIVE REFERENCE EXAMPLE ${idx + 1} — NOT TARGET] Title: ${title}${category ? ` | Category: ${category}` : ''}` +
                  (summary ? ` | Verified Tailor Summary: ${summary}` : '') +
                  formatTrainingExampleMeta(ex) +
                  (exMarkings.length ? ` | Markings: ${exMarkings.join('; ')}` : ''),
                );
              });
              if (mergedTrainingParts.length === 0) {
                driveParts.push(`--- END OF REFERENCE EXAMPLES. THE FOLLOWING PHOTO(S) ARE THE ACTUAL TARGET GARMENT TO ANALYZE AND DRAFT ---`);
                mergedTrainingParts.push(...driveParts);
              } else {
                // Insert before the closing separator of mergedTrainingParts
                mergedTrainingParts.splice(mergedTrainingParts.length - 1, 0, ...driveParts);
              }
            }
          }
        } catch (driveErr) {
          console.warn('[extract-pattern] Drive training lookup skipped:', driveErr);
        }
      }

      // Step B: Targeted shape list for the detected garment group(s) (+ safety net if unclear)
      const targetedShapeIds = getShapeIdsForGarment(detectedGroups);

      const preScanBlock = preScan
        ? `STRUCTURE PRE-SCAN RESULT (use this to separate views, parts, and layers cleanly):\n` +
          `${JSON.stringify(preScan)}\n` +
          `PART-BY-PART WORKING RULES:\n` +
          `1. Separate views: Use any detected back view specifically for back neckline, closure (closure, backClosureType), train (backTrainCm), and back seams — NEVER mix front and back details.\n` +
          `2. Separate garment parts: Analyze the primary garment (isPrimary=true) in all main JSON fields. For EVERY additional secondary part (isPrimary=false, e.g. detachable cape, overskirt, jacket, bolero, separate top), populate "detectedComponents" with nameAr, category, isRemovable, fabricSpecific, stretchPercent (follow the Fabric & Stretch Rule), fit, lengthCm, notesAr, needsSeparatePattern, and suggestedShapeIds (ONLY exact IDs from the relevant CAD shape list below).\n` +
          `3. Preserve layers individually: Map every layer from layerBreakdown into "skirtLayers" (for skirts/dresses) or as clear Arabic notes in detectedComponents[].notesAr.\n` +
          `4. CAD handoff: Pass exact shapeIds and accurate parameters to the app's parametric formulas; leave customPieces empty [] unless there are at most 3 small flat trim pieces (< 35 cm).\n` +
          `Also populate optional "detectedViews" and "multiPartSummary" in your JSON output.\n\n`
        : '';

      const markingsBlock = userMarkings.length
        ? `HIGHEST PRIORITY — User-drawn markings on the current target photo:\n` +
          userMarkings.map((mk: string, i: number) => `  ${i + 1}. ${mk}`).join('\n') +
          `\nYou MUST honor every user marking above in the extracted JSON.\n`
        : '';

      const correctionsBlock = mergedCorrections.length
        ? `PRIORITY RULE: Always treat the user's saved Google Drive training examples and past corrections below as the highest-priority reference for terminology, fabric/stretch judgment, and tailoring conventions.\n` +
          `HIGH PRIORITY — Learned past tailor corrections (NEVER repeat these mistakes):\n` +
          mergedCorrections.map((rule: string, i: number) => `  ${i + 1}. ${rule}`).join('\n') +
          `\n`
        : '';

      const promptText =
        `Analyze the TARGET garment photo(s) step-by-step using this 6-step tailoring checklist:\n` +
        `Step 1 (Base Garment & Fabric): Identify category, baseGarment, useTailoredDraft, fabric, fabricSpecific, stretchPercent (strictly follow the Fabric & Stretch Rule), fit, and ease.\n` +
        `Step 2 (Bodice & Neckline): Identify bodiceStyle, neckline, necklineDepthCm, necklineWidthCm (10-32), backNeckDepthCm, strapWidthCm (1-10 if strapped/sleeveless), collarType, lapelWidthCm, hasPrincessSeam, hasBackYoke, hasUpperYoke, hasCorsetLacing, hasCape, hasBib. For bridal/evening corset gowns, set isCorsetGown=true, corsetPanels (6/8/10), hasBoningChannels, and backClosureType.\n` +
        `Step 3 (Sleeves & Cuffs): Identify sleeveType, sleeveStyleDetail, hasCuff, hasFlaredCuff.\n` +
        `Step 4 (Lower Body & Length): Identify skirtStyle, skirtTiers, waistPosition, waistbandWidthCm (2-12), shapingType, pleatCount (0-12), pleatDepthCm (0-8), gatherRatio, slitLengthCm, slitPosition, backTrainCm, pantsFit, pantsStyle, abayaStyle, jacketStyle, lengthCm, hasPeplum, hasHemBand. For bridal/layered evening gowns, populate skirtLayers (lining, tulle, main, lace_overlay — each with style, fabricType in Arabic, and hasTrain).\n` +
        `Step 5 (Closures, Pockets, Trims & Motifs): Identify closure, buttonCount, isDoubleBreasted, hasChestPocket, hasHipPocket, hasPocketFlap, hasKangarooPocket, hasWeltPocket, hasBelt, hasBeltLoops, hasBowTie, hasRuffleCollar, hasOversizedBow. Populate "motifs" for any visible print/logo, 3D flower, embroidery, patch, lace border, or allover fabric pattern with layoutType, offsetTopCm, offsetCenterCm, and widthCm/heightCm scaled to bust=${measurements.bust} cm (needsTemplate=true ONLY for sewn fabric 3D parts, NEVER for print or allover_pattern).\n` +
        `Step 6 (Targeted CAD Shapes & Parameters): Focus on exact parameters and pick up to 10 exact matching IDs for "shapeIds" from the curated list below (${targetedShapeIds.length} relevant shapes). Do NOT generate main garment blocks in "customPieces" (at most 3 small flat trim pieces under 35 cm, otherwise []).\n\n` +
        preScanBlock +
        `User target body measurements (cm): bust=${measurements.bust}, waist=${measurements.waist}, hip=${measurements.hip}, shoulder=${measurements.shoulder}, backLength=${measurements.backLength}, topLength=${measurements.topLength}, sleeveLength=${measurements.sleeveLength}, dressLength=${measurements.dressLength}, skirtLength=${measurements.skirtLength}, inseam=${measurements.inseam}.\n` +
        (userNotes ? `Additional user tailoring note (HIGH PRIORITY): ${userNotes}\n` : '') +
        markingsBlock +
        correctionsBlock +
        `Relevant CAD shape IDs (${targetedShapeIds.length}):\n${targetedShapeIds.join(', ')}\n` +
        `Return ONLY valid JSON conforming to the response schema.`;

      const contents: any[] = [...mergedTrainingParts, ...imageParts, promptText];

      let parsed: any = null;
      for (let attempt = 1; attempt <= 2 && !parsed; attempt++) {
        try {
          const response = await generateContentWithFallback(
            ai,
            activeModel,
            {
              contents,
              config: {
                systemInstruction,
                responseMimeType: 'application/json',
                ...(attempt === 1 ? { responseSchema: PATTERN_RESPONSE_SCHEMA } : {}),
                maxOutputTokens: 8192,
              },
            },
            (used) => {
              activeModel = used;
            },
          );
          parsed = safeParseJson(response?.text || '');
          if (!parsed) console.warn(`[extract-pattern] Pass 1 attempt ${attempt} returned invalid/truncated JSON`);
        } catch (err) {
          console.warn(`[extract-pattern] Pass 1 attempt ${attempt} error:`, err);
          if (attempt === 2) throw err;
        }
      }

      if (!parsed) {
        res.status(502).json({ error: 'لم يتمكن المحرك من استخراج بيانات الباترون من هذه الصورة. جرب صورة أوضح للقطعة.' });
        return;
      }

      // Unified normalization + quality check BEFORE deciding whether Self-Audit is needed
      const evaluateDraft = (draft: any) => {
        const normalizedPlan = normalizeExtractedPlan(draft, {
          lang,
          measurements,
          hasBackPhoto: Boolean(cleanedBackB64),
          preScan,
        });
        const qc = validateAndNormalizeAnalysis(
          {
            ...normalizedPlan,
            confidence: draft?.confidence,
            clarifyingQuestionsAr: draft?.clarifyingQuestionsAr,
            constructionHints: draft?.constructionHints,
            suggestedSlots: draft?.suggestedSlots,
          },
          Boolean(cleanedBackB64),
          inputMode,
        );
        return { normalizedPlan, qc };
      };

      let { normalizedPlan: plan, qc: qualityCheck } = evaluateDraft(parsed);

      const conf = qualityCheck.extras.confidence;
      const anyNotHighConfidence =
        conf.overall !== 'high' ||
        conf.fabric !== 'high' ||
        conf.closure !== 'high' ||
        conf.construction !== 'high';
      const hasWarningsOrContradictions =
        qualityCheck.extras.qualityWarningsAr.length > 0 ||
        (Array.isArray(plan.warnings) && plan.warnings.length > 0);
      const shouldRunSelfAudit = anyNotHighConfidence || hasWarningsOrContradictions;

      if (shouldRunSelfAudit) {
        try {
          const auditContents: any[] = contents.slice(0, -1);
          auditContents.push(
            `Audit this extracted 2D sewing-pattern JSON against the original garment photo(s). Fix ANY missed or wrong detail (hood/stand/peter_pan/sailor collar, sweetheart/off_shoulder/halter/cowl neckline, mermaid/circle skirtStyle, pantsStyle, abayaStyle, jacketStyle, bishop/tulip/puff/bell/raglan/batwing sleeves, hasCape, hasOversizedBow, hasFlaredCuff, hasCorsetLacing, hasKangarooPocket, hasWeltPocket, hasBeltLoops, hasBib, hasUpperYoke, hasPeplum, hasBowTie, hasRuffleCollar, backTrainCm, zipper/buttons, shapeIds). Keep customPieces empty [] unless max 3 small flat trims (< 35 cm). Return ONLY the complete corrected JSON.\nDraft JSON:\n${JSON.stringify(parsed)}`,
          );
          const auditRes = await generateContentWithFallback(
            ai,
            activeModel,
            {
              contents: auditContents,
              config: {
                systemInstruction,
                responseMimeType: 'application/json',
                responseSchema: PATTERN_RESPONSE_SCHEMA,
                maxOutputTokens: 8192,
              },
            },
            (used) => {
              activeModel = used;
            },
          );
          const audited = safeParseJson(auditRes?.text || '');
          if (audited) {
            parsed = audited;
            const reEvaluated = evaluateDraft(parsed);
            plan = reEvaluated.normalizedPlan;
            qualityCheck = reEvaluated.qc;
          }
        } catch (auditErr) {
          console.warn('[extract-pattern] conditional self-audit skipped:', auditErr);
        }
      }

      let finalPlan: Record<string, any> = {
        ...plan,
        ...qualityCheck.planPatches,
        confidence: qualityCheck.extras.confidence,
        clarifyingQuestionsAr: qualityCheck.extras.clarifyingQuestionsAr,
        qualityWarningsAr: qualityCheck.extras.qualityWarningsAr,
        constructionHints: qualityCheck.extras.constructionHints,
        suggestedSlots: qualityCheck.extras.suggestedSlots,
        recommendedMuslinTest: qualityCheck.extras.recommendedMuslinTest,
      };

      const skipSecondPass = Boolean(body.skipSecondPass);
      const hasSevereContradiction = qualityCheck.extras.qualityWarningsAr.some((w) =>
        /دانتيل|قطن|كورسيه|بلوفر|تعارض|مطاطية/.test(w),
      );
      const shouldRunSecondPass =
        !skipSecondPass &&
        (qualityCheck.extras.confidence.overall === 'low' || hasSevereContradiction);

      let secondPassRan = false;
      let secondPassSummaryAr = '';

      if (shouldRunSecondPass) {
        try {
          const disputedPoints: string[] = [];
          if (qualityCheck.extras.confidence.fabric === 'low' || hasSevereContradiction) {
            disputedPoints.push('1) Verify exact fabricSpecific, stretchPercent (0-50), and whether sheer/lace (isSheerOrLace).');
          }
          if (qualityCheck.extras.confidence.closure === 'low' || finalPlan.isCorsetGown) {
            disputedPoints.push('2) Verify closure (zipper/lacing/buttons/pullover) and whether it is a structured corset (isCorsetGown).');
          }
          if (disputedPoints.length === 0) {
            disputedPoints.push('1) Re-check garment structure, fabricSpecific, and closure against the image(s).');
          }

          const secondPassPrompt =
            `Targeted verification check (max 3 disputed fields only). Return ONLY valid JSON:\n` +
            `{"fabricSpecific":"...","stretchPercent":0,"isSheerOrLace":false,"closure":"...","isCorsetGown":false,"summaryAr":"short Arabic summary of what was verified"}\n` +
            `Disputed points:\n${disputedPoints.slice(0, 3).join('\n')}\n` +
            `Previous draft values: fabricSpecific=${finalPlan.fabricSpecific}, stretchPercent=${finalPlan.stretchPercent}, closure=${finalPlan.closure}, isCorsetGown=${Boolean(finalPlan.isCorsetGown)}.`;

          const timeoutMs = 11000;
          const secondResp = await Promise.race([
            generateContentWithFallback(ai, activeModel, {
              contents: [...imageParts, secondPassPrompt],
              config: { responseMimeType: 'application/json', maxOutputTokens: 512 },
            }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Second pass timeout')), timeoutMs),
            ),
          ]);

          const secondParsed = safeParseJson(String(secondResp?.text || ''));
          if (secondParsed && typeof secondParsed === 'object') {
            const allowedClosures = new Set(['zipper', 'buttons', 'lacing', 'pullover', 'wrap', 'open']);
            const patchedCandidate = {
              ...finalPlan,
              ...(typeof secondParsed.fabricSpecific === 'string' && secondParsed.fabricSpecific.trim()
                ? { fabricSpecific: secondParsed.fabricSpecific.trim().slice(0, 32) }
                : {}),
              ...(Number.isFinite(Number(secondParsed.stretchPercent))
                ? { stretchPercent: Math.max(0, Math.min(50, Math.round(Number(secondParsed.stretchPercent)))) }
                : {}),
              ...(typeof secondParsed.closure === 'string' && allowedClosures.has(secondParsed.closure.trim())
                ? { closure: secondParsed.closure.trim() }
                : {}),
              ...(typeof secondParsed.isCorsetGown === 'boolean'
                ? { isCorsetGown: secondParsed.isCorsetGown }
                : {}),
              constructionHints: {
                ...(finalPlan.constructionHints || {}),
                ...(typeof secondParsed.isSheerOrLace === 'boolean'
                  ? { isSheerOrLace: secondParsed.isSheerOrLace }
                  : {}),
              },
            };
            const recheck = validateAndNormalizeAnalysis(patchedCandidate, Boolean(cleanedBackB64), inputMode);
            finalPlan = {
              ...patchedCandidate,
              ...recheck.planPatches,
              confidence: recheck.extras.confidence,
              clarifyingQuestionsAr: recheck.extras.clarifyingQuestionsAr,
              qualityWarningsAr: recheck.extras.qualityWarningsAr,
              constructionHints: recheck.extras.constructionHints,
              suggestedSlots: recheck.extras.suggestedSlots,
              recommendedMuslinTest: recheck.extras.recommendedMuslinTest,
            };
            secondPassRan = true;
            secondPassSummaryAr = sanitizeString(
              secondParsed.summaryAr,
              180,
              'تم التحقق مجدداً من القماش والإغلاق والتفاصيل غير الواضحة.',
            );
          }
        } catch (secondErr) {
          console.warn('[extract-pattern] Second pass skipped/timed out, keeping pass 1:', secondErr);
        }
      }

      if (secondPassRan) {
        finalPlan.secondPassRan = true;
        finalPlan.secondPassSummaryAr = secondPassSummaryAr;
      }

      res.json({
        plan: finalPlan,
        usedCorrectionsCount,
        usedCorrectionTopicsAr,
        secondPassRan,
        ...(secondPassSummaryAr ? { secondPassSummaryAr } : {}),
      });
    } catch (err: any) {
      const status = Number(err?.status || err?.statusCode) || 500;
      const msg = String(err?.message || 'Unexpected error');
      if (status === 403 || msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED')) {
        res.status(403).json({ error: 'مفتاح Gemini API غير صالح أو يفتقر للصلاحية.' });
        return;
      }
      if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({ error: 'تم تجاوز حد الطلبات المؤقت. يرجى المحاولة بعد قليل.' });
        return;
      }
      console.error('[extract-pattern]', err);
      res.status(500).json({ error: 'حدث خطأ أثناء تحليل الصورة. يرجى المحاولة مرة أخرى.' });
    }
  });

  app.post('/api/generate-flat-sketch', async (req, res) => {
    try {
      const body = req.body || {};
      const rawImage = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const mimeType =
        typeof body.mimeType === 'string' && ALLOWED_MIMES.has(body.mimeType)
          ? body.mimeType
          : 'image/jpeg';

      const cleanedB64 = rawImage.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
      if (!cleanedB64 || cleanedB64.length < 100 || !/^[A-Za-z0-9+/=]+$/.test(cleanedB64)) {
        res.status(400).json({ error: 'يرجى رفع صورة واضحة للملابس أولاً.' });
        return;
      }
      if (Math.floor((cleanedB64.length * 3) / 4) > MAX_IMAGE_BYTES) {
        res.status(413).json({ error: 'حجم الصورة كبير جداً (الحد الأقصى 6 ميجابايت).' });
        return;
      }

      let cleanedBackB64 = '';
      const backMimeType =
        typeof body.backMimeType === 'string' && ALLOWED_MIMES.has(body.backMimeType)
          ? body.backMimeType
          : 'image/jpeg';
      if (typeof body.backImageBase64 === 'string' && body.backImageBase64.trim()) {
        const c = body.backImageBase64.trim().replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
        if (!c || c.length < 100 || !/^[A-Za-z0-9+/=]+$/.test(c)) {
          res.status(400).json({ error: 'صورة الظهر المرفقة غير صالحة.' });
          return;
        }
        if (Math.floor((c.length * 3) / 4) > MAX_IMAGE_BYTES) {
          res.status(413).json({ error: 'حجم صورة الظهر كبير جداً (الحد الأقصى 6 ميجابايت).' });
          return;
        }
        cleanedBackB64 = c;
      }

      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({ error: 'مفتاح Gemini API غير مهيأ على الخادم. يرجى إضافة GEMINI_API_KEY.' });
        return;
      }

      const imageModel = (process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-lite-image').trim();
      const usedBackPhoto = Boolean(cleanedBackB64);

      const sketchPrompt = [
        'Create a clean, professional technical fashion flat sketch (garment flat drawing) of the garment shown in the uploaded photo(s).',
        'LAYOUT: Show TWO flat views side by side on the same canvas — the FRONT view on the left and the BACK view on the right, both laid completely flat, upright, symmetrical, and aligned at the shoulders and hem.',
        'STYLE: Pure solid white background (#FFFFFF). Crisp, clean dark charcoal/black technical vector-like ink outlines and fine construction stitching lines only. Subtle, very light gray shading or fine line texture is allowed ONLY to indicate embroidery, lace, sheer tulle, or special fabric texture zones.',
        'STRICT EXCLUSIONS: NO human model, NO body, NO mannequin, NO hands, NO head, NO hair, NO shoes, NO bags or accessories, NO studio background or floor shadows, NO text, NO labels, NO letters, NO numbers, NO measurement lines or arrows, and NO watermarks.',
        'TAILORING FIDELITY: Faithfully preserve the exact neckline, collar/lapels, buttons/zipper/lacing closure, sleeve shape and length, garment length, waist seam, darts, princess seams, pockets, pleats/gathers, slits, cuffs, hem shape, and embroidery/lace zones from the photo.',
        usedBackPhoto
          ? 'BACK VIEW: A second photo showing the back of the garment is provided. Use that second photo strictly and accurately to draw the BACK view on the right.'
          : 'BACK VIEW: Only the front photo is provided. Draw a clean, realistic, construction-consistent BACK view on the right that matches the front silhouette, shoulder line, sleeves, and hem length, with a neat standard back construction.',
      ].join('\n');

      const contentParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
        { inlineData: { mimeType, data: cleanedB64 } },
      ];
      if (cleanedBackB64) {
        contentParts.push({ inlineData: { mimeType: backMimeType, data: cleanedBackB64 } });
      }
      contentParts.push({ text: sketchPrompt });

      const SKETCH_TIMEOUT_MS = 30_000;
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutHandle = setTimeout(() => {
          const err = new Error('SKETCH_TIMEOUT');
          (err as any).status = 504;
          reject(err);
        }, SKETCH_TIMEOUT_MS);
      });

      let response: Awaited<ReturnType<typeof ai.models.generateContent>>;
      try {
        response = await Promise.race([
          ai.models.generateContent({
            model: imageModel,
            contents: contentParts,
            config: {
              responseModalities: ['IMAGE'],
              imageConfig: { aspectRatio: '4:3' },
            },
          }),
          timeoutPromise,
        ]);
      } finally {
        if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
      }

      const parts = response?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find(
        (p: any) => p?.inlineData && typeof p.inlineData.data === 'string' && p.inlineData.data.length > 100,
      );
      if (!imgPart?.inlineData?.data) {
        res.status(502).json({
          error: 'لم يتمكن نموذج الذكاء الاصطناعي من إنشاء رسم الاسكتش لهذه الصورة. يمكنك المتابعة بتحليل الصورة الأصلية مباشرة.',
        });
        return;
      }

      const outMime =
        typeof imgPart.inlineData.mimeType === 'string' && ALLOWED_MIMES.has(imgPart.inlineData.mimeType)
          ? imgPart.inlineData.mimeType
          : 'image/png';

      res.json({
        sketchDataUrl: `data:${outMime};base64,${imgPart.inlineData.data}`,
        backEstimated: !usedBackPhoto,
        usedBackPhoto,
      });
    } catch (err: any) {
      const status = Number(err?.status || err?.statusCode) || 500;
      const msg = String(err?.message || 'Unexpected error');
      if (status === 504 || msg === 'SKETCH_TIMEOUT') {
        res.status(504).json({ error: 'استغرق رسم الاسكتش وقتاً أطول من المتوقع. يرجى المحاولة مرة أخرى.' });
        return;
      }
      if (status === 403 || msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED')) {
        res.status(403).json({ error: 'مفتاح Gemini API غير صالح أو لا يملك صلاحية إنشاء الصور.' });
        return;
      }
      if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({ error: 'تم تجاوز حد طلبات إنشاء الصور مؤقتاً. يرجى المحاولة بعد قليل.' });
        return;
      }
      if (
        status === 404 ||
        status === 400 ||
        msg.includes('NOT_FOUND') ||
        msg.includes('not supported') ||
        msg.includes('INVALID_ARGUMENT')
      ) {
        res.status(502).json({
          error: 'نموذج إنشاء الصور غير متاح أو غير مدعوم بهذا المفتاح حالياً. يمكنك المتابعة بتحليل الصورة الأصلية مباشرة.',
        });
        return;
      }
      console.error('[generate-flat-sketch]', err);
      res.status(500).json({ error: 'تعذر إنشاء رسم الاسكتش حالياً. يرجى المحاولة مرة أخرى.' });
    }
  });

  app.post('/api/estimate-measurements', async (req, res) => {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        res.status(503).json({ error: 'مفتاح Gemini API غير مُعد على الخادم.' });
        return;
      }
      const body = req.body || {};
      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const mimeType = typeof body.mimeType === 'string' && ALLOWED_MIMES.has(body.mimeType) ? body.mimeType : 'image/jpeg';
      const mode: 'body' | 'flatlay' = body.mode === 'flatlay' ? 'flatlay' : 'body';
      const heightCm = Math.max(80, Math.min(220, Number(body.heightCm) || 168));
      const cleanedB64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
      if (!cleanedB64 || cleanedB64.length < 100) {
        res.status(400).json({ error: 'يرجى رفع صورة واضحة أولاً.' });
        return;
      }
      if (Math.floor((cleanedB64.length * 3) / 4) > MAX_IMAGE_BYTES) {
        res.status(413).json({ error: 'حجم الصورة كبير جداً (الحد الأقصى 6 ميجابايت).' });
        return;
      }

      const ai = new GoogleGenAI({ apiKey });
      const model = process.env.GEMINI_MODEL || 'gemini-helium';
      const prompt =
        mode === 'flatlay'
          ? `Analyze this flat-lay garment photo. Look for an A4 paper sheet (21.0 × 29.7 cm) or credit card (8.56 × 5.4 cm) or ruler as a scale reference if visible, and estimate the full body/garment tailoring measurements in cm. Return ONLY valid JSON with keys: bust, waist, hip, shoulder, backLength, topLength, sleeveLength, dressLength, skirtLength, inseam (all numbers in cm), confidence (0-100), noteAr (short Arabic note explaining the scale reference used).`
          : `Analyze this full-body photo of a person whose height is ${heightCm} cm. Using human anthropometric proportions calibrated to ${heightCm} cm height, estimate realistic tailoring body measurements in cm. Return ONLY valid JSON with keys: bust, waist, hip, shoulder, backLength, topLength, sleeveLength, dressLength, skirtLength, inseam (all numbers in cm), confidence (0-100), noteAr (short Arabic note explaining the estimation).`;

      const response = await generateContentWithFallback(ai, model, {
        contents: [{ inlineData: { mimeType, data: cleanedB64 } }, prompt],
        config: { responseMimeType: 'application/json', temperature: 0.1 },
      });

      const raw = (response?.text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const parsed = JSON.parse(raw);
      const clamp = (v: unknown, min: number, max: number, fb: number) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.round(Math.max(min, Math.min(max, n)) * 10) / 10 : fb;
      };
      res.json({
        measurements: {
          bust: clamp(parsed?.bust, 50, 160, 94),
          waist: clamp(parsed?.waist, 45, 150, 76),
          hip: clamp(parsed?.hip, 55, 170, 100),
          shoulder: clamp(parsed?.shoulder, 24, 65, 41),
          backLength: clamp(parsed?.backLength, 22, 60, 42),
          topLength: clamp(parsed?.topLength, 30, 100, 64),
          sleeveLength: clamp(parsed?.sleeveLength, 25, 80, 60),
          dressLength: clamp(parsed?.dressLength, 55, 165, 110),
          skirtLength: clamp(parsed?.skirtLength, 30, 120, 65),
          inseam: clamp(parsed?.inseam, 35, 100, 78),
        },
        confidence: clamp(parsed?.confidence, 40, 99, 82),
        noteAr: typeof parsed?.noteAr === 'string' && parsed.noteAr.trim() ? parsed.noteAr.trim() : 'تم تقدير المقاسات تلقائياً من الصورة بنجاح.',
      });
    } catch (err: any) {
      const status = Number(err?.status || err?.statusCode) || 500;
      const msg = String(err?.message || 'Unexpected error');
      if (status === 403 || msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED')) {
        res.status(403).json({ error: 'مفتاح Gemini API غير صالح أو يفتقر للصلاحية.' });
        return;
      }
      if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({ error: 'تم تجاوز حد الطلبات المؤقت. يرجى المحاولة بعد قليل.' });
        return;
      }
      console.error('[estimate-measurements]', err);
      res.status(500).json({ error: 'تعذر قراءة المقاسات من الصورة. يرجى المحاولة بصورة أوضح.' });
    }
  });

  app.post('/api/sewing-assistant/ask', async (req, res) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({ error: 'مفتاح الذكاء الاصطناعي (GEMINI_API_KEY) غير مُعد على الخادم حالياً.' });
        return;
      }

      const body = req.body || {};
      const question = typeof body.question === 'string' ? body.question.trim() : '';
      if (!question || question.length > 1000) {
        res.status(400).json({
          error: !question
            ? 'يرجى كتابة سؤالك أولاً.'
            : 'السؤال طويل جداً (الحد الأقصى 1000 حرف). يرجى اختصاره.',
        });
        return;
      }

      const rawHistory = Array.isArray(body.history) ? body.history : [];
      const history = rawHistory
        .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
        .slice(-6)
        .map((m: any) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          text: m.text.trim().slice(0, 800),
        }));

      const ctx = body.context && typeof body.context === 'object' ? body.context : {};
      const safeContext = {
        seamAllowanceCm: Number(ctx.seamAllowanceCm ?? 1.5),
        parts: Array.isArray(ctx.parts) ? ctx.parts.slice(0, 20) : [],
        warnings: Array.isArray(ctx.warnings) ? ctx.warnings.slice(0, 10) : [],
        stepTitles: Array.isArray(ctx.stepTitles) ? ctx.stepTitles.slice(0, 20) : [],
      };

      const systemInstruction =
        `أنت خبير خياطة وتفصيل ودود وصبور تشرح بالعربية البسيطة والواضحة. ` +
        `أجب عن سؤال المستخدم حول خياطة هذا الموديل بشكل مختصر، عملي، ومرتّب بنقاط مرقّمة عند الحاجة، ` +
        `بما يتناسب مع القطع والأقمشة وهامش الخياطة المذكورة في السياق فقط. ` +
        `لا تخترع مقاسات جسم غير موجودة، وإذا كان التصميم ضيقاً (مثل الكورسيه) أو القماش حساساً (مثل الدانتيل أو التول) فاذكر بصدق أهمية عمل قطعة تجربة (بروفة أولية).`;

      const historyBlock = history.length
        ? `\nالمحادثة السابقة:\n${history.map((h: { role: string; text: string }) => `${h.role === 'user' ? 'المستخدم' : 'المساعد'}: ${h.text}`).join('\n')}\n`
        : '';

      const prompt =
        `سياق الموديل المختار حالياً (بدون أي بيانات شخصية):\n${JSON.stringify(safeContext)}\n` +
        historyBlock +
        `\nسؤال المستخدم الآن:\n${question}`;

      const model = process.env.GEMINI_MODEL || 'gemini-helium';
      const response = await generateContentWithFallback(ai, model, {
        contents: prompt,
        config: { systemInstruction, maxOutputTokens: 1024 },
      });

      const answer = String(response?.text || '').trim();
      if (!answer) {
        res.status(502).json({ error: 'لم يرسل المساعد إجابة واضحة. يرجى المحاولة مرة أخرى.' });
        return;
      }
      res.json({ ok: true, answer });
    } catch (err: any) {
      const status = Number(err?.status || err?.statusCode) || 502;
      console.error('[sewing-assistant/ask]', err);
      if (status === 429 || String(err?.message || '').includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({ error: 'تم تجاوز حد الطلبات المؤقت للمساعد. يرجى الانتظار قليلاً والمحاولة مجدداً.' });
        return;
      }
      res.status(502).json({ error: 'تعذر الاتصال بمساعد الخياطة حالياً. يرجى المحاولة مرة أخرى.' });
    }
  });

  app.post('/api/pattern-edit/parse', async (req, res) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({ error: 'مفتاح الذكاء الاصطناعي (GEMINI_API_KEY) غير مُعد على الخادم حالياً.' });
        return;
      }

      const body = req.body || {};
      const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
      if (!instruction || instruction.length > 500) {
        res.status(400).json({
          error: !instruction
            ? 'يرجى كتابة التعديل المطلوب أولاً.'
            : 'النص طويل جداً (الحد الأقصى 500 حرف). يرجى اختصاره.',
        });
        return;
      }

      const ctx = body.context && typeof body.context === 'object' ? body.context : {};
      // Strictly anonymized snapshot — never accept or forward customer name/phone/notes
      const safeContext = {
        seamAllowanceCm: Number(ctx.seamAllowanceCm ?? 1.5),
        splitCorsetPanels: Boolean(ctx.splitCorsetPanels),
        fabricWidthCm: Number(ctx.fabricWidthCm ?? 140),
        fabricLayout: ctx.fabricLayout === 'open' ? 'open' : 'folded',
        targetMeasurements: ctx.targetMeasurements && typeof ctx.targetMeasurements === 'object'
          ? {
              bustCm: Number(ctx.targetMeasurements.bustCm || 92),
              waistCm: Number(ctx.targetMeasurements.waistCm || 74),
              hipCm: Number(ctx.targetMeasurements.hipCm || 98),
              shoulderCm: Number(ctx.targetMeasurements.shoulderCm || 40),
              armLengthCm: Number(ctx.targetMeasurements.armLengthCm || 60),
              neckCm: Number(ctx.targetMeasurements.neckCm || 37),
              backLengthCm: Number(ctx.targetMeasurements.backLengthCm || 41),
            }
          : undefined,
        parts: Array.isArray(ctx.parts) ? ctx.parts.slice(0, 20) : [],
      };

      const systemInstruction =
        `You are a strict JSON parser for a 2D sewing-pattern assembler. ` +
        `Translate the user's Arabic, German, or English edit instruction into ONLY valid JSON:\n` +
        `{"actions":[...],"summaryAr":"short Arabic summary","warningsAr":[],"unsupportedAr":""}\n` +
        `ALLOWED action objects ONLY (NEVER output coordinates or code):\n` +
        `- {"type":"set_seam_allowance","value":0|1|1.5|2}\n` +
        `- {"type":"set_split_corset_panels","value":true|false}\n` +
        `- {"type":"set_part_flag","slot":"optional_slot","flag":"includeDarts"|"includeBoning"|"includeLining"|"onFold"|"mirrorPair","value":true|false}\n` +
        `- {"type":"set_corset_panels","value":2|3|4}\n` +
        `- {"type":"set_cut_spec","slot":"optional_slot","cutMain":0..20,"cutLining":0..20,"cutInterfacing":0..20}\n` +
        `- {"type":"set_fabric_badge","slot":"optional_slot","fabricNameAr":"...","stretchPercent":0..100,"isSheerOrLace":true|false}\n` +
        `- {"type":"set_part_param","slot":"optional_slot","param":"collarHeightCm"|"sleeveLengthCm"|"necklineDepthCm"|"lengthCm"|"easeCm"|"stretchPercent","mode":"set"|"delta","value":number}\n` +
        `- {"type":"adjust_target_measurement","key":"bustCm"|"waistCm"|"hipCm"|"shoulderCm"|"armLengthCm"|"neckCm"|"backLengthCm","mode":"set"|"delta","value":number}\n` +
        `- {"type":"set_part_note","slot":"optional_slot","noteAr":"short Arabic note"}\n` +
        `- {"type":"run_auto_fit"}\n` +
        `- {"type":"set_fabric_layout_prefs","fabricWidthCm":60..300,"fabricLayout":"folded"|"open"}\n` +
        `If the user asks for something not supported by these actions (e.g. a 3D view, a brand-new garment type, or a missing slot), explain honestly in Arabic inside "unsupportedAr" instead of inventing actions.`;

      const model = process.env.GEMINI_MODEL || 'gemini-helium';
      const response = await generateContentWithFallback(ai, model, {
        contents: `Current anonymized pattern state:\n${JSON.stringify(safeContext)}\n\nUser instruction:\n${instruction}`,
        config: { systemInstruction, responseMimeType: 'application/json', maxOutputTokens: 1024 },
      });

      const rawText = String(response?.text || '')
        .trim()
        .replace(/^```(?:json)?/i, '')
        .replace(/```$/i, '')
        .trim();
      let parsed: any = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const first = rawText.indexOf('{');
        const last = rawText.lastIndexOf('}');
        if (first >= 0 && last > first) {
          parsed = JSON.parse(rawText.slice(first, last + 1));
        }
      }
      if (!parsed || typeof parsed !== 'object') {
        res.status(502).json({ error: 'تعذر فهم استجابة المساعد الذكي.' });
        return;
      }

      const allowedTypes = new Set([
        'set_seam_allowance', 'set_split_corset_panels', 'set_part_flag', 'set_corset_panels',
        'set_cut_spec', 'set_fabric_badge', 'set_part_param', 'adjust_target_measurement',
        'set_part_note', 'run_auto_fit', 'set_fabric_layout_prefs',
      ]);
      const actions = Array.isArray(parsed.actions)
        ? parsed.actions.filter((a: any) => a && typeof a === 'object' && allowedTypes.has(String(a.type))).slice(0, 12)
        : [];
      const summaryAr = sanitizeString(parsed.summaryAr, 200, '');
      const warningsAr = Array.isArray(parsed.warningsAr)
        ? parsed.warningsAr.map((w: unknown) => sanitizeString(w, 160, '')).filter(Boolean).slice(0, 6)
        : [];
      const unsupportedAr = sanitizeString(parsed.unsupportedAr, 220, '');

      res.json({ ok: true, actions, summaryAr, warningsAr, unsupportedAr });
    } catch (err: any) {
      const status = Number(err?.status || err?.statusCode) || 502;
      console.error('[pattern-edit/parse]', err);
      if (status === 429 || String(err?.message || '').includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({ error: 'تم تجاوز حد الطلبات المؤقت. يرجى المحاولة بعد قليل.' });
        return;
      }
      res.status(502).json({ error: 'تعذر تحليل أمر التعديل عبر الذكاء الاصطناعي.' });
    }
  });

  app.post('/api/pattern-compose/suggest', async (req, res) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({ error: 'مفتاح الذكاء الاصطناعي (GEMINI_API_KEY) غير مُعد على الخادم حالياً.' });
        return;
      }

      const body = req.body || {};
      const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
      if (!instruction || instruction.length > 500) {
        res.status(400).json({
          error: !instruction
            ? 'يرجى كتابة وصف الباترون المطلوب أولاً.'
            : 'النص طويل جداً (الحد الأقصى 500 حرف). يرجى اختصاره.',
        });
        return;
      }

      // Strictly anonymized template & part metadata — never accept or forward customer PII
      const safeDriveParts = Array.isArray(body.availableDriveParts)
        ? body.availableDriveParts.slice(0, 100).map((p: any) => ({
            id: sanitizeString(p?.id, 120, ''),
            title: sanitizeString(p?.title, 100, ''),
            slot: sanitizeString(p?.slot, 40, ''),
            fabricNameAr: sanitizeString(p?.fabricNameAr, 40, ''),
            verified: Boolean(p?.verified),
          })).filter((p: any) => p.id && p.slot)
        : [];

      const safeCatalogTemplates = Array.isArray(body.availableCatalogTemplates)
        ? body.availableCatalogTemplates.slice(0, 20).map((t: any) => ({
            id: sanitizeString(t?.id, 80, ''),
            titleAr: sanitizeString(t?.titleAr, 120, ''),
            slots: Array.isArray(t?.slots) ? t.slots.map((s: any) => sanitizeString(s, 40, '')).filter(Boolean) : [],
            fabricTipAr: sanitizeString(t?.fabricTipAr, 140, ''),
          })).filter((t: any) => t.id)
        : [];

      const safeCurrentParts = Array.isArray(body.currentParts)
        ? body.currentParts.slice(0, 20).map((p: any) => ({
            id: sanitizeString(p?.id, 120, ''),
            slot: sanitizeString(p?.slot, 40, ''),
            title: sanitizeString(p?.title, 100, ''),
          })).filter((p: any) => p.slot)
        : [];

      const systemInstruction =
        `You are a strict JSON pattern composer for a 2D sewing-pattern assembler. ` +
        `NEVER invent coordinates, body measurements, or template IDs. ` +
        `Choose ONLY from the real IDs provided in availableDriveParts (source: "drive") or availableCatalogTemplates (source: "catalog"), ` +
        `or use source: "generated_slot" with an official PatternSlot key if no saved template exists for that slot (and mark reasonAr as "مُولّد تلقائياً لعدم وجود قالب محفوظ").\n` +
        `Official PatternSlot keys: collar, neckline, bodice, sleeve_right, sleeve_left, skirt, corset, waistband, train, pocket, closure_strip, detail, pleat_zone, slit.\n` +
        `If the user wants to ADD or REPLACE only specific part(s) (e.g. add a sleeve or replace the skirt) while keeping the rest of currentParts, set "mode": "add_or_replace_parts" and set "replaceExistingSlot": true when replacing.\n` +
        `If the user asks for a complete new garment, set "mode": "replace_all".\n` +
        `Return ONLY valid JSON matching:\n` +
        `{"mode":"replace_all"|"add_or_replace_parts","selectedTemplateId":"optional","partsToUse":[{"source":"drive"|"catalog"|"generated_slot","id":"exact_id","slot":"PatternSlot","titleAr":"...","reasonAr":"...","replaceExistingSlot":false}],"options":{"seamAllowanceCm":1.5,"splitCorsetPanels":false,"includeDarts":true,"includeBoning":false,"corsetPanels":3,"includeLining":false,"fabricNameAr":"","isSheerOrLace":false,"stretchPercent":0},"summaryAr":"...","missingOrUnsupportedAr":"...","warningsAr":[]}`;

      const model = process.env.GEMINI_MODEL || 'gemini-helium';
      const response = await generateContentWithFallback(ai, model, {
        contents: JSON.stringify({
          instruction,
          availableDriveParts: safeDriveParts,
          availableCatalogTemplates: safeCatalogTemplates,
          currentParts: safeCurrentParts,
        }),
        config: { systemInstruction, responseMimeType: 'application/json', maxOutputTokens: 1536 },
      });

      const rawText = String(response?.text || '')
        .trim()
        .replace(/^```(?:json)?/i, '')
        .replace(/```$/i, '')
        .trim();
      let parsed: any = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const first = rawText.indexOf('{');
        const last = rawText.lastIndexOf('}');
        if (first >= 0 && last > first) {
          parsed = JSON.parse(rawText.slice(first, last + 1));
        }
      }
      if (!parsed || typeof parsed !== 'object') {
        res.status(502).json({ error: 'تعذر فهم استجابة المساعد الذكي.' });
        return;
      }

      const plan = sanitizeComposePlan(parsed, safeDriveParts, safeCatalogTemplates);
      res.json({ ok: true, plan });
    } catch (err: any) {
      const status = Number(err?.status || err?.statusCode) || 502;
      console.error('[pattern-compose/suggest]', err);
      if (status === 429 || String(err?.message || '').includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({ error: 'تم تجاوز حد الطلبات المؤقت. يرجى المحاولة بعد قليل.' });
        return;
      }
      res.status(502).json({ error: 'تعذر اقتراح تجميع القوالب عبر الذكاء الاصطناعي.' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'نقطة النهاية (API) غير موجودة.' });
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
