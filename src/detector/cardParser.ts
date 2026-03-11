import { Rank, Suit, Region } from '../types';
import { loadImage, cropToCanvas, preprocessForOCR, ocrRegionRaw } from './ocr';

export interface ParsedCard {
  rank: Rank;
  suit: Suit;
  confidence: number;
}

const VALID_RANKS = new Set(['2','3','4','5','6','7','8','9','10','J','Q','K','A']);

function fixRankOCR(raw: string): Rank {
  let cleaned = raw
    .replace(/\s/g, '')
    .toUpperCase()
    // Common OCR misreads
    .replace(/[Il|]/g, '1')
    .replace(/O/g, '0');

  if (cleaned === '10' || cleaned === '1O') return '10';
  if (cleaned === 'IO' || cleaned === 'I0') return '10';

  if (VALID_RANKS.has(cleaned)) return cleaned as Rank;

  // Try first char
  if (cleaned.length >= 1 && VALID_RANKS.has(cleaned[0])) return cleaned[0] as Rank;

  return 'unknown';
}

/**
 * Sample pixels in the center-lower 40% of the card to detect the large suit symbol.
 * GOP3 cards: clean white background, solid red or black suit symbols.
 */
function detectSuit(
  ctx: CanvasRenderingContext2D,
  cardW: number,
  cardH: number
): { suit: Suit; confidence: number } {
  // Sample the central suit symbol area (roughly 30-70% height, 20-80% width)
  const x0 = Math.floor(cardW * 0.20);
  const y0 = Math.floor(cardH * 0.32);
  const w  = Math.floor(cardW * 0.60);
  const h  = Math.floor(cardH * 0.40);
  if (w <= 0 || h <= 0) return { suit: 'unknown', confidence: 0 };

  const { data } = ctx.getImageData(x0, y0, w, h);

  let redPx = 0, blackPx = 0, total = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i+1], b = data[i+2], a = data[i+3];
    if (a < 100) continue;
    // Skip near-white background
    if (r > 210 && g > 210 && b > 210) continue;
    total++;

    // Vivid red → hearts or diamonds
    if (r > 160 && g < 90 && b < 90) { redPx++; continue; }

    // Near-black → spades or clubs
    if (r < 90 && g < 90 && b < 90) { blackPx++; }
  }

  if (total < 4) return { suit: 'unknown', confidence: 0 };

  const redRatio   = redPx   / total;
  const blackRatio = blackPx / total;

  if (redRatio > 0.10) {
    // Distinguish hearts (wider at top) vs diamonds (widest at middle)
    const halfH = Math.floor(h / 2);
    const topData = ctx.getImageData(x0, y0, w, halfH).data;
    const botData = ctx.getImageData(x0, y0 + halfH, w, halfH).data;
    let topR = 0, botR = 0;
    for (let i = 0; i < topData.length; i += 4) {
      if (topData[i] > 160 && topData[i+1] < 90 && topData[i+2] < 90) topR++;
    }
    for (let i = 0; i < botData.length; i += 4) {
      if (botData[i] > 160 && botData[i+1] < 90 && botData[i+2] < 90) botR++;
    }
    // Hearts: wider top (two bumps), narrower bottom
    const suit: Suit = topR >= botR * 0.9 ? 'hearts' : 'diamonds';
    return { suit, confidence: Math.min(redRatio * 4, 1) };
  }

  if (blackRatio > 0.10) {
    const halfH = Math.floor(h / 2);
    const topData = ctx.getImageData(x0, y0, w, halfH).data;
    const botData = ctx.getImageData(x0, y0 + halfH, w, halfH).data;
    let topB = 0, botB = 0;
    for (let i = 0; i < topData.length; i += 4) {
      if (topData[i] < 90 && topData[i+1] < 90 && topData[i+2] < 90) topB++;
    }
    for (let i = 0; i < botData.length; i += 4) {
      if (botData[i] < 90 && botData[i+1] < 90 && botData[i+2] < 90) botB++;
    }
    // Spades: pointed top is wider, clubs: top three lobes wider
    const suit: Suit = topB >= botB * 0.85 ? 'spades' : 'clubs';
    return { suit, confidence: Math.min(blackRatio * 4, 1) };
  }

  return { suit: 'unknown', confidence: 0 };
}

export async function parseCard(cardImageBase64: string): Promise<ParsedCard> {
  try {
    const img = await loadImage(cardImageBase64);
    if (img.width < 5 || img.height < 5) return { rank: 'unknown', suit: 'unknown', confidence: 0 };

    const canvas = document.createElement('canvas');
    canvas.width  = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);

    // Rank: top-left corner, roughly 35% width × 30% height
    const rankRegion: Region = {
      x: 2,
      y: 2,
      width:  Math.max(4, Math.floor(img.width * 0.38)),
      height: Math.max(4, Math.floor(img.height * 0.28)),
    };
    const rankCanvas    = cropToCanvas(img, rankRegion);
    const processedRank = preprocessForOCR(rankCanvas, 'card');
    const rankText      = await ocrRegionRaw(processedRank.toDataURL('image/png'), 'card');
    const rank          = fixRankOCR(rankText);

    // Suit: pixel color analysis on center area
    const { suit, confidence: suitConf } = detectSuit(ctx, img.width, img.height);

    const rankConf = rank !== 'unknown' ? 0.75 : 0;
    return { rank, suit, confidence: (rankConf + suitConf) / 2 };
  } catch (err) {
    console.warn('Card parse failed:', err);
    return { rank: 'unknown', suit: 'unknown', confidence: 0 };
  }
}

/**
 * Detects if a region contains a playing card (front or back, any game variant).
 *
 * Supports:
 *  - Blue card backs (GOP3 web)
 *  - Red card backs (Betclic Poker)
 *  - White card fronts (any game)
 */
export function isCardBackPresent(imageData: ImageData): boolean {
  const { data } = imageData;
  let bluePx = 0, redBackPx = 0, whitePx = 0;
  const total = data.length / 4;
  if (total === 0) return false;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i+1], b = data[i+2], a = data[i+3];
    if (a < 80) continue;

    // Blue card back (GOP3 web): strong blue dominance
    if (b > 130 && b > r * 1.4 && b > g * 1.2 && r < 110) bluePx++;

    // Red card back (Betclic Poker): strong red dominance
    if (r > 130 && r > b * 1.4 && r > g * 1.1 && b < 110) redBackPx++;

    // White card face: near-white
    if (r > 210 && g > 210 && b > 210) whitePx++;
  }

  return (
    (bluePx   / total) > 0.10 ||
    (redBackPx / total) > 0.10 ||
    (whitePx  / total) > 0.30    // white card face takes up most of the region
  );
}

/**
 * Returns true if the region is empty table felt (no card present).
 * Handles multiple table colors:
 *  - Red felt (GOP3 web, Betclic Poker)
 *  - Green felt (some poker clients)
 *  - Blue felt (Betclic, other clients)
 */
export function isTableGreen(imageData: ImageData): boolean {
  const { data } = imageData;
  let feltPx = 0;
  const total = data.length / 4;
  if (total === 0) return true;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i+1], b = data[i+2], a = data[i+3];
    if (a < 80) continue;

    // Red felt (GOP3 web / Betclic)
    const isRed   = r > 100 && r > g * 1.3 && r > b * 1.3 && g < 120;
    // Green felt
    const isGreen = g > 80  && g > r * 1.25 && g > b * 1.15;
    // Blue felt (Betclic Poker table)
    const isBlue  = b > 80  && b > r * 1.2  && b > g * 1.1  && r < 130;
    // Dark grey/black table border area
    const isDark  = r < 60  && g < 60 && b < 60;

    if (isRed || isGreen || isBlue || isDark) feltPx++;
  }

  // If more than 50% of pixels are table-colored → no card
  return (feltPx / total) > 0.50;
}
