export interface ImageQualityResult {
  score: 'good' | 'warning';
  warningsAr: string[];
  width: number;
  height: number;
  avgBrightness: number;
  sharpness: number;
}

export interface NormalizedCropRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذر قراءة الصورة لفحص الجودة.'));
    img.src = src;
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Pure browser-side image quality check (~320px canvas, zero AI cost).
 * Thresholds:
 * - Resolution: shorter side < 400px -> warning
 * - Aspect ratio: > 3:1 or < 1:3 -> warning
 * - Brightness (0..255): < 55 (too dark) or > 225 (overexposed) -> warning
 * - Sharpness (Laplacian variance on 320px luminance): < 45 -> warning
 */
export async function analyzeImageQuality(fileOrDataUrl: File | string): Promise<ImageQualityResult> {
  const src = typeof fileOrDataUrl === 'string' ? fileOrDataUrl : await fileToDataUrl(fileOrDataUrl);
  const img = await loadImageElement(src);
  const origW = img.naturalWidth || img.width || 0;
  const origH = img.naturalHeight || img.height || 0;

  const maxSide = 320;
  const scale = Math.min(1, maxSide / Math.max(1, origW, origH));
  const w = Math.max(16, Math.round(origW * scale));
  const h = Math.max(16, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      score: 'good',
      warningsAr: [],
      width: origW,
      height: origH,
      avgBrightness: 128,
      sharpness: 100,
    };
  }
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const gray = new Float32Array(w * h);
  let sumLum = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    gray[p] = lum;
    sumLum += lum;
  }
  const avgBrightness = Math.round(sumLum / Math.max(1, gray.length));

  // Simple 4-neighbor Laplacian variance for sharpness
  let sumLap = 0;
  let sumLapSq = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const lap =
        4 * gray[idx] -
        gray[idx - 1] -
        gray[idx + 1] -
        gray[idx - w] -
        gray[idx + w];
      sumLap += lap;
      sumLapSq += lap * lap;
      count++;
    }
  }
  const meanLap = sumLap / Math.max(1, count);
  const variance = sumLapSq / Math.max(1, count) - meanLap * meanLap;
  const sharpness = Math.round(Math.max(0, variance));

  const warningsAr: string[] = [];
  if (Math.min(origW, origH) < 400) {
    warningsAr.push(`دقة الصورة منخفضة (${origW}×${origH} بكسل) — يُفضّل صورة أوضح بدقة أعلى من 400 بكسل.`);
  }
  const ratio = origW / Math.max(1, origH);
  if (ratio > 3 || ratio < 1 / 3) {
    warningsAr.push('أبعاد الصورة ممتدة جداً — يُنصح بقص الصورة على الفستان فقط.');
  }
  if (avgBrightness < 55) {
    warningsAr.push('الصورة مظلمة قليلاً — الإضاءة الجيدة تساعد على قراءة التفاصيل والدرزات بدقة.');
  } else if (avgBrightness > 225) {
    warningsAr.push('الإضاءة في الصورة ساطعة جداً — قد تختفي تفاصيل القماش الفاتح.');
  }
  if (sharpness < 45) {
    warningsAr.push('الصورة غير واضحة أو مهتزة قليلاً — يُفضّل صورة ثابتة وواضحة.');
  }

  return {
    score: warningsAr.length > 0 ? 'warning' : 'good',
    warningsAr,
    width: origW,
    height: origH,
    avgBrightness,
    sharpness,
  };
}

export async function cropImageDataUrl(
  dataUrl: string,
  rectNormalized: NormalizedCropRect,
): Promise<{ dataUrl: string; base64: string }> {
  const img = await loadImageElement(dataUrl);
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;

  const nx = Math.max(0, Math.min(0.95, rectNormalized.x));
  const ny = Math.max(0, Math.min(0.95, rectNormalized.y));
  const nw = Math.max(0.05, Math.min(1 - nx, rectNormalized.w));
  const nh = Math.max(0.05, Math.min(1 - ny, rectNormalized.h));

  const sx = Math.round(nx * origW);
  const sy = Math.round(ny * origH);
  const sw = Math.max(16, Math.round(nw * origW));
  const sh = Math.max(16, Math.round(nh * origH));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر إنشاء لوحة القص.');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  const outUrl = canvas.toDataURL('image/jpeg', 0.92);
  const base64 = outUrl.split(',')[1] || '';
  return { dataUrl: outUrl, base64 };
}
