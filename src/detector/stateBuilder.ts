import { GameState, Card, Player, Region } from '../types';
import { GOP3_REGIONS, REFERENCE_WIDTH, REFERENCE_HEIGHT } from './regions';
import { ocrRegion, loadImage, cropToCanvas } from './ocr';
import { parseCard, isCardBackPresent, isTableGreen } from './cardParser';

// GameBounds: sub-area of the captured image that contains the game
export interface GameBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  captureWidth: number;
  captureHeight: number;
}

function parseNumber(raw: string): number {
  if (!raw) return 0;

  // Strip known non-numeric characters
  let s = raw
    .replace(/€|\$|£/g, '')  // currency symbols
    .replace(/\s/g, '')       // spaces (e.g. "1 900" → "1900")
    .trim();

  // Handle French/European decimal format: "0,60" → treat as cents → 60
  // This catches spin prize amounts like "0,60€"
  if (/^\d+,\d{1,2}$/.test(s)) {
    const float = parseFloat(s.replace(',', '.'));
    if (float < 10) return Math.round(float * 100); // cents → chips
    return Math.round(float);
  }

  // Handle dot-decimal: "0.60" → 60
  if (/^\d+\.\d{1,2}$/.test(s)) {
    const float = parseFloat(s);
    if (float < 10) return Math.round(float * 100);
    return Math.round(float);
  }

  // Strip anything that's not a digit now
  const digits = s.replace(/[^0-9]/g, '');
  return digits.length > 0 ? parseInt(digits, 10) : 0;
}

function parseOpponentInfo(raw: string): { name: string; stack: number } {
  const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length >= 2) {
    return { name: lines[0], stack: parseNumber(lines[lines.length - 1]) };
  }
  if (lines.length === 1) {
    return lines[0].match(/\d/)
      ? { name: '', stack: parseNumber(lines[0]) }
      : { name: lines[0], stack: 0 };
  }
  return { name: '', stack: 0 };
}

function parseActions(raw: string): string[] {
  return raw
    .split(/\s{3,}|\||\n/)
    .map(s => s.trim())
    .filter(s => s.length > 2);
}

/**
 * Transforms a reference region (1440x900) into absolute pixel coords
 * within the captured image, using the game bounds if provided.
 */
function resolveRegion(region: Region, bounds: GameBounds | null, imgW: number, imgH: number): Region {
  if (bounds) {
    // Scale region from 1440x900 reference → game bounds area
    const scaleX = bounds.width / REFERENCE_WIDTH;
    const scaleY = bounds.height / REFERENCE_HEIGHT;
    return {
      x: Math.round(bounds.x + region.x * scaleX),
      y: Math.round(bounds.y + region.y * scaleY),
      width: Math.round(region.width * scaleX),
      height: Math.round(region.height * scaleY),
    };
  }
  // No bounds: scale from reference to full capture dimensions
  const scaleX = imgW / REFERENCE_WIDTH;
  const scaleY = imgH / REFERENCE_HEIGHT;
  return {
    x: Math.round(region.x * scaleX),
    y: Math.round(region.y * scaleY),
    width: Math.round(region.width * scaleX),
    height: Math.round(region.height * scaleY),
  };
}

async function checkCardPresence(
  img: HTMLImageElement,
  region: Region
): Promise<{ hasCards: boolean; isGreen: boolean }> {
  const canvas = cropToCanvas(img, region);
  const ctx = canvas.getContext('2d')!;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return {
    hasCards: isCardBackPresent(imageData),
    isGreen: isTableGreen(imageData),
  };
}

async function detectDealerPosition(
  img: HTMLImageElement,
  region: Region
): Promise<'bottom' | 'left' | 'right' | 'top' | null> {
  const canvas = cropToCanvas(img, region);
  const ctx = canvas.getContext('2d')!;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;

  const grayRegions: { x: number; y: number }[] = [];
  const step = 4;
  for (let py = 0; py < canvas.height; py += step) {
    for (let px = 0; px < canvas.width; px += step) {
      const idx = (py * canvas.width + px) * 4;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      if (r > 170 && r < 230 && g > 170 && g < 230 && b > 170 && b < 230) {
        if (Math.abs(r - g) + Math.abs(g - b) + Math.abs(r - b) < 30) {
          grayRegions.push({ x: px, y: py });
        }
      }
    }
  }
  if (grayRegions.length < 3) return null;

  const avgX = grayRegions.reduce((s, p) => s + p.x, 0) / grayRegions.length;
  const avgY = grayRegions.reduce((s, p) => s + p.y, 0) / grayRegions.length;
  const relX = avgX / canvas.width;
  const relY = avgY / canvas.height;

  if (relY > 0.65) return 'bottom';
  if (relY < 0.35) return 'top';
  if (relX < 0.4) return 'left';
  if (relX > 0.6) return 'right';
  return null;
}

export async function buildGameState(
  fullFrameBase64: string,
  bounds: GameBounds | null = null
): Promise<GameState> {
  const img = await loadImage(fullFrameBase64);
  const imgW = img.width;
  const imgH = img.height;

  // Shorthand to resolve any reference region to absolute coords
  const resolve = (region: Region) => resolveRegion(region, bounds, imgW, imgH);

  const rawOCRDebug: Record<string, string> = {};

  // Run all OCR tasks in parallel
  const ocrTasks: Record<string, Promise<string>> = {
    holeCard1:      ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.holeCard1),      'card'),
    holeCard2:      ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.holeCard2),      'card'),
    communityCard1: ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.communityCard1), 'card'),
    communityCard2: ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.communityCard2), 'card'),
    communityCard3: ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.communityCard3), 'card'),
    communityCard4: ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.communityCard4), 'card'),
    communityCard5: ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.communityCard5), 'card'),
    pot:            ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.pot),            'number'),
    userStack:      ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.userStack),      'number'),
    opponentLeft:   ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.opponentLeft),   'text'),
    opponentRight:  ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.opponentRight),  'text'),
    opponentTop:    ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.opponentTop),    'text'),
    betLeft:        ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.betLeft),        'number'),
    betCenter:      ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.betCenter),      'number'),
    betRight:       ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.betRight),       'number'),
    betTop:         ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.betTop),         'number'),
    actionsBar:     ocrRegion(fullFrameBase64, resolve(GOP3_REGIONS.actionsBar),     'text'),
  };

  const entries = Object.entries(ocrTasks);
  const results = await Promise.all(entries.map(([, p]) => p));
  const ocrResults: Record<string, string> = {};
  entries.forEach(([key], i) => {
    ocrResults[key] = results[i];
    rawOCRDebug[key] = results[i];
  });

  // Parse hole cards
  const hc1Canvas = cropToCanvas(img, resolve(GOP3_REGIONS.holeCard1));
  const hc2Canvas = cropToCanvas(img, resolve(GOP3_REGIONS.holeCard2));
  const [parsedHC1, parsedHC2] = await Promise.all([
    parseCard(hc1Canvas.toDataURL()),
    parseCard(hc2Canvas.toDataURL()),
  ]);

  let holeCards: [Card, Card] | null = null;
  if (parsedHC1.rank !== 'unknown' && parsedHC2.rank !== 'unknown') {
    holeCards = [
      { rank: parsedHC1.rank, suit: parsedHC1.suit },
      { rank: parsedHC2.rank, suit: parsedHC2.suit },
    ];
  }

  // Parse community cards
  const communityCards: Card[] = [];
  const communityKeys = [
    'communityCard1', 'communityCard2', 'communityCard3', 'communityCard4', 'communityCard5',
  ] as const;

  for (const key of communityKeys) {
    const region = resolve(GOP3_REGIONS[key]);
    const cardCanvas = cropToCanvas(img, region);
    const ctx = cardCanvas.getContext('2d')!;
    const cardImageData = ctx.getImageData(0, 0, cardCanvas.width, cardCanvas.height);
    if (isTableGreen(cardImageData)) break;

    const parsed = await parseCard(cardCanvas.toDataURL());
    if (parsed.rank !== 'unknown') {
      communityCards.push({ rank: parsed.rank, suit: parsed.suit });
    } else {
      break;
    }
  }

  // Opponent card detection regions (relative to 1440x900)
  const opponentCardRegions = {
    left:  { x: 160, y: 370, width: 80, height: 60 },
    right: { x: 1080, y: 370, width: 80, height: 60 },
    top:   { x: 970,  y: 100, width: 80, height: 60 },
  };

  const [leftCards, rightCards, topCards] = await Promise.all([
    checkCardPresence(img, resolve(opponentCardRegions.left)),
    checkCardPresence(img, resolve(opponentCardRegions.right)),
    checkCardPresence(img, resolve(opponentCardRegions.top)),
  ]);

  const leftInfo  = parseOpponentInfo(ocrResults.opponentLeft);
  const rightInfo = parseOpponentInfo(ocrResults.opponentRight);
  const topInfo   = parseOpponentInfo(ocrResults.opponentTop);

  const players: Player[] = [
    {
      name: 'VOUS', stack: parseNumber(ocrResults.userStack),
      currentBet: parseNumber(ocrResults.betCenter),
      isUser: true, position: 'bottom', hasCards: holeCards !== null,
    },
    {
      name: leftInfo.name || 'Joueur G', stack: leftInfo.stack,
      currentBet: parseNumber(ocrResults.betLeft),
      isUser: false, position: 'left', hasCards: leftCards.hasCards,
    },
    {
      name: rightInfo.name || 'Joueur D', stack: rightInfo.stack,
      currentBet: parseNumber(ocrResults.betRight),
      isUser: false, position: 'right', hasCards: rightCards.hasCards,
    },
    {
      name: topInfo.name || 'Joueur H', stack: topInfo.stack,
      currentBet: parseNumber(ocrResults.betTop),
      isUser: false, position: 'top', hasCards: topCards.hasCards,
    },
  ];

  const availableActions = parseActions(ocrResults.actionsBar);
  const dealerPosition = await detectDealerPosition(img, resolve(GOP3_REGIONS.dealerZone));

  return {
    holeCards,
    communityCards,
    pot: parseNumber(ocrResults.pot),
    players,
    dealerPosition,
    availableActions,
    rawOCRDebug,
  };
}
