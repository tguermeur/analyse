import { Region } from '../types';

// Reference resolution — calibrated from Betclic Poker Spin & Rush screenshots
// All coordinates are expressed in the game viewport coordinate space.
// Use the "Définir zone jeu" tool to map these to wherever the game appears on screen.
export const REFERENCE_WIDTH  = 1024;
export const REFERENCE_HEIGHT = 564;

/**
 * How these were measured:
 *  - Screenshot of full assistant app: 1024×632
 *  - Game content area within preview: x=15..645, y=108..605  (630×497 px)
 *  - Proportional coords scaled to 1024×564 reference
 *
 * Layout (Betclic Poker Spin & Rush, 3 players):
 *  bottom = user (TeoG29), left = RAISE player, right = world_59 player
 */
export const GOP3_REGIONS = {

  // ── USER HOLE CARDS ── large white cards, bottom center ───────────────
  // Two cards side by side, partially behind the character model
  holeCard1:        { x: 451, y: 367, width: 100, height: 108 },
  holeCard2:        { x: 551, y: 367, width: 100, height: 108 },

  // ── COMMUNITY CARDS ── horizontal row, center of table ────────────────
  communityCard1:   { x: 264, y: 158, width: 76,  height: 108 },
  communityCard2:   { x: 340, y: 158, width: 76,  height: 108 },
  communityCard3:   { x: 416, y: 158, width: 76,  height: 108 },
  communityCard4:   { x: 492, y: 158, width: 76,  height: 108 },
  communityCard5:   { x: 568, y: 158, width: 76,  height: 108 },

  // ── POT ── dark oval/pill with "Pot total" label + number ─────────────
  // Captures "Pot total\n60" — parseNumber strips non-digits → 60
  pot:              { x: 380, y: 190, width: 230, height: 95  },

  // ── USER NAMEPLATE ── dark bar bottom center: "TeoG29 / 460" ──────────
  userStack:        { x: 300, y: 402, width: 400, height: 62  },

  // ── OPPONENT NAMEPLATES ────────────────────────────────────────────────
  // Left (RAISE/480): yellow-ish nameplate on the left side
  opponentLeft:     { x: 8,   y: 288, width: 265, height: 68  },
  // Right (world_59/500): nameplate on the right side
  opponentRight:    { x: 730, y: 288, width: 285, height: 68  },
  // Top (partial, 3rd player if present, e.g. in 4-player tables)
  opponentTop:      { x: 390, y: 40,  width: 220, height: 55  },

  // ── BET AMOUNTS ── shown next to/below player, between player and table ─
  // Left player bet (e.g. "40")
  betLeft:          { x: 215, y: 285, width: 120, height: 55  },
  // Bottom player (user) bet
  betCenter:        { x: 432, y: 400, width: 120, height: 48  },
  // Right player bet (e.g. "20")
  betRight:         { x: 670, y: 285, width: 120, height: 55  },
  // Top player bet
  betTop:           { x: 432, y: 135, width: 120, height: 48  },

  // ── ACTIONS BAR ── dark bar at very bottom ────────────────────────────
  // "CHECK / SE COUCHER", "TOUT SUIVRE", "SUIVRE ACTUEL", "RELANCER"…
  actionsBar:       { x: 35,  y: 500, width: 955, height: 62  },

  // ── DEALER BUTTON ZONE ── right area of table ─────────────────────────
  dealerZone:       { x: 350, y: 160, width: 320, height: 260 },

} as const;

export type RegionKey = keyof typeof GOP3_REGIONS;

export function scaleRegion(
  region: Region,
  targetWidth: number,
  targetHeight: number
): Region {
  const scaleX = targetWidth  / REFERENCE_WIDTH;
  const scaleY = targetHeight / REFERENCE_HEIGHT;
  return {
    x:      Math.round(region.x      * scaleX),
    y:      Math.round(region.y      * scaleY),
    width:  Math.round(region.width  * scaleX),
    height: Math.round(region.height * scaleY),
  };
}

export function scaleAllRegions(
  targetWidth: number,
  targetHeight: number
): Record<RegionKey, Region> {
  const scaled = {} as Record<RegionKey, Region>;
  for (const [key, region] of Object.entries(GOP3_REGIONS)) {
    scaled[key as RegionKey] = scaleRegion(region, targetWidth, targetHeight);
  }
  return scaled;
}
