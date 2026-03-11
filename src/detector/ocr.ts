import Tesseract from 'tesseract.js';
import { Region } from '../types';

type OCRType = 'number' | 'card' | 'text';

const schedulers: Record<OCRType, Tesseract.Scheduler | null> = {
  number: null,
  card:   null,
  text:   null,
};

// Characters allowed per region type
// number: include comma + period + € so "0,60€" and "1.900" are captured fully
const WHITELISTS: Record<OCRType, string> = {
  number: '0123456789 .,€',
  card:   '23456789JQKA',
  text:   '',
};

// Tesseract page segmentation modes per type
// PSM.SINGLE_LINE = '7', PSM.SINGLE_WORD = '8', PSM.AUTO = '3'
const PSM_MODES: Record<OCRType, Tesseract.PSM> = {
  number: Tesseract.PSM.SINGLE_LINE,
  card:   Tesseract.PSM.SINGLE_WORD,
  text:   Tesseract.PSM.AUTO,
};

export async function initOCR(workersPerType = 2): Promise<void> {
  const types: OCRType[] = ['number', 'card', 'text'];

  await Promise.all(types.map(async (type) => {
    const scheduler = Tesseract.createScheduler();
    for (let i = 0; i < workersPerType; i++) {
      const worker = await Tesseract.createWorker('eng');
      const params: Partial<Tesseract.WorkerParams> = {
        tessedit_pageseg_mode: PSM_MODES[type],
      };
      if (WHITELISTS[type]) {
        params.tessedit_char_whitelist = WHITELISTS[type];
      }
      await worker.setParameters(params);
      scheduler.addWorker(worker);
    }
    schedulers[type] = scheduler;
  }));
}

export async function terminateOCR(): Promise<void> {
  await Promise.all(Object.values(schedulers).map(s => s?.terminate()));
  schedulers.number = null;
  schedulers.card   = null;
  schedulers.text   = null;
}

// ─── Canvas utilities ─────────────────────────────────

export function cropToCanvas(img: HTMLImageElement, region: Region): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width  = Math.max(1, region.width);
  canvas.height = Math.max(1, region.height);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, region.x, region.y, region.width, region.height, 0, 0, region.width, region.height);
  return canvas;
}

/**
 * Upscale a canvas by a given factor (better OCR accuracy on small regions).
 */
function upscaleCanvas(canvas: HTMLCanvasElement, factor: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width  = canvas.width  * factor;
  out.height = canvas.height * factor;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, 0, 0, out.width, out.height);
  return out;
}

export function preprocessForOCR(canvas: HTMLCanvasElement, type: OCRType): HTMLCanvasElement {
  // Upscale small regions for better OCR accuracy
  const minDim = Math.min(canvas.width, canvas.height);
  let scaled = canvas;
  if (minDim < 80) {
    const factor = Math.ceil(80 / minDim);
    scaled = upscaleCanvas(canvas, factor);
  }

  const ctx = scaled.getContext('2d')!;
  const imageData = ctx.getImageData(0, 0, scaled.width, scaled.height);
  const data = imageData.data;

  if (type === 'number') {
    // GOP3 stacks: light/white text on dark background.
    // We invert to get dark text on white → Tesseract works much better this way.
    for (let i = 0; i < data.length; i += 4) {
      const avg = (data[i] + data[i + 1] + data[i + 2]) / 3;
      // Threshold: bright pixels (text) → black; dark pixels (bg) → white
      const val = avg > 110 ? 0 : 255;
      data[i] = val; data[i + 1] = val; data[i + 2] = val;
    }
  } else if (type === 'card') {
    // Playing cards: dark text on white card background.
    // Simple binarization keeping dark text dark.
    for (let i = 0; i < data.length; i += 4) {
      const avg = (data[i] + data[i + 1] + data[i + 2]) / 3;
      const val = avg < 140 ? 0 : 255;
      data[i] = val; data[i + 1] = val; data[i + 2] = val;
    }
  }
  // 'text': no preprocessing (keep colors for Tesseract)

  ctx.putImageData(imageData, 0, 0);
  return scaled;
}

export function loadImage(base64: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = base64;
  });
}

// ─── OCR functions ────────────────────────────────────

export async function ocrRegion(
  fullImageBase64: string,
  region: Region,
  type: OCRType
): Promise<string> {
  const scheduler = schedulers[type];
  if (!scheduler) throw new Error(`OCR scheduler "${type}" not initialized.`);

  try {
    const img      = await loadImage(fullImageBase64);
    const cropped  = cropToCanvas(img, region);
    const processed = preprocessForOCR(cropped, type);
    const { data } = await scheduler.addJob('recognize', processed);
    return data.text.trim();
  } catch (err) {
    console.warn('OCR failed for region:', region, err);
    return '';
  }
}

export async function ocrRegionRaw(
  imageDataUrl: string,
  type: OCRType
): Promise<string> {
  const scheduler = schedulers[type];
  if (!scheduler) throw new Error(`OCR scheduler "${type}" not initialized.`);
  try {
    const { data } = await scheduler.addJob('recognize', imageDataUrl);
    return data.text.trim();
  } catch {
    return '';
  }
}

export function cropRegionToDataUrl(img: HTMLImageElement, region: Region): string {
  return cropToCanvas(img, region).toDataURL('image/png');
}
